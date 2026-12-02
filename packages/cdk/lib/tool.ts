import { GuCertificate } from '@guardian/cdk/lib/constructs/acm';
import type { GuStack } from '@guardian/cdk/lib/constructs/core';
import { GuCname } from '@guardian/cdk/lib/constructs/dns';
import { GuLambdaFunction } from '@guardian/cdk/lib/constructs/lambda';
import { GuApiLambda } from '@guardian/cdk/lib/patterns/api-lambda';
import { Duration } from 'aws-cdk-lib';
import {
	EndpointType,
	IdentitySource,
	RequestAuthorizer,
	ResponseType,
} from 'aws-cdk-lib/aws-apigateway';
import { type Policy, PolicyStatement } from 'aws-cdk-lib/aws-iam';
import { Architecture, Runtime } from 'aws-cdk-lib/aws-lambda';
import { StringParameter } from 'aws-cdk-lib/aws-ssm';
import { attachPoliciesToLambda } from './lambda';

const app = 'affiliate-products-tool';

/**
 * The affiliate products tool: one Lambda (affiliate-products-server) serving both the
 * client app and its API from a single origin, behind API Gateway on a custom domain.
 */
export function createTool(
	scope: GuStack,
	{
		domainName,
		policies,
	}: {
		domainName: string;
		/** Policies attached to the tool Lambda's role. */
		policies: Policy[];
	},
): GuApiLambda {
	// Neither dev-gutools.co.uk nor gutools.co.uk is in Route 53, so the first deploy
	// waits until the certificate's DNS validation record has been added manually.
	const certificate = new GuCertificate(scope, { app, domainName });

	const toolLambda = new GuApiLambda(scope, 'AffiliateProductsTool', {
		app,
		fileName: `${app}.zip`,
		handler: 'index.handler',
		runtime: Runtime.NODEJS_22_X,
		architecture: Architecture.ARM_64,
		monitoringConfiguration: { noMonitoring: true },
		api: {
			id: 'AffiliateProductsToolApi',
			// The API's only rate limit, applied across every Lambda instance. Per-IP limits
			// would need WAF.
			deployOptions: {
				throttlingRateLimit: 20,
				throttlingBurstLimit: 50,
			},
			// Lets the Lambda return binary files such as the favicon. Only responses the
			// Lambda base64-encodes are converted, so text responses are unaffected.
			binaryMediaTypes: ['*/*'],
			endpointConfiguration: { types: [EndpointType.REGIONAL] },
			domainName: {
				domainName,
				certificate,
				endpointType: EndpointType.REGIONAL,
			},
			// The routes are added below, so that only the pages need a login at the gateway.
			proxy: false,
		},
	});

	// Rejects requests for the tool's pages without a valid Panda cookie, so that API Gateway
	// redirects them to the login page. It's built into the tool's zip.
	const authorizerLambda = new GuLambdaFunction(
		scope,
		'AffiliateProductsToolAuthorizer',
		{
			app: `${app}-authorizer`,
			fileName: `${app}.zip`,
			handler: 'authorizer.handler',
			runtime: Runtime.NODEJS_22_X,
			architecture: Architecture.ARM_64,
		},
	);
	const authorizer = new RequestAuthorizer(
		scope,
		'AffiliateProductsToolPandaAuthorizer',
		{
			handler: authorizerLambda,
			identitySources: [IdentitySource.header('Cookie')],
			// Cached for the cookie, so a page's files and reloads don't each call the authoriser.
			// A cookie that expires gets through for at most this long, to the Lambda, which
			// checks every request itself and redirects it to the login page.
			resultsCacheTtl: Duration.minutes(5),
		},
	);

	const { api } = toolLambda;
	api.root.addMethod('ANY', undefined, { authorizer });
	api.root.addProxy({ defaultMethodOptions: { authorizer } });
	// The client's fetches and Composer's iframe can't follow a redirect to the login page, so
	// the Lambda answers these with a 401 instead.
	api.root.addResource('api').addProxy();
	api.root.addResource('embed').addMethod('ANY');

	// The tool's domain is a subdomain of its stage's Panda domain, as is the login page's.
	const pandaDomain = domainName.split('.').slice(1).join('.');
	const loginUrl = `https://login.${pandaDomain}/login?returnUrl=${encodeURIComponent(`https://${domainName}/`)}`;
	api.addGatewayResponse('UnauthorizedRedirect', {
		type: ResponseType.UNAUTHORIZED,
		statusCode: '302',
		responseHeaders: {
			// The single quotes mark a static value.
			Location: `'${loginUrl}'`,
		},
	});

	// The public key for checking Panda cookies for Auth. verification.
	for (const lambda of [toolLambda, authorizerLambda]) {
		lambda.addToRolePolicy(
			new PolicyStatement({
				actions: ['s3:GetObject'],
				resources: ['arn:aws:s3:::pan-domain-auth-settings/*.settings.public'],
			}),
		);
	}

	// Users' permissions, as cached by the permissions service.
	toolLambda.addToRolePolicy(
		new PolicyStatement({
			actions: ['s3:GetObject'],
			resources: [`arn:aws:s3:::permissions-cache/${scope.stage}/*`],
		}),
	);

	// The Skimlinks merchants' domains, written by skimlinks-lambda, for counting the links
	// in articles that are sent through Skimlinks.
	toolLambda.addToRolePolicy(
		new PolicyStatement({
			actions: ['s3:GetObject'],
			resources: [
				'arn:aws:s3:::gu-skimlinks-store/skimlinks/skimlinks-domains.csv',
			],
		}),
	);

	attachPoliciesToLambda(toolLambda, policies);

	// This parameter is consumed by https://github.com/guardian/waf.
	new StringParameter(scope, 'ApiGatewaySsmParam', {
		parameterName: `/infosec/waf/services/${scope.stage}/${app}-api-gateway-arn`,
		description: `The ARN of the API Gateway for ${app}-${scope.stage}. This parameter is created via CDK.`,
		stringValue: toolLambda.api.deploymentStage.stageArn,
	});

	new GuCname(scope, 'AffiliateProductsToolCname', {
		app,
		domainName,
		resourceRecord: toolLambda.api.domainName!.domainNameAliasDomainName,
		ttl: Duration.hours(1),
	});

	return toolLambda;
}
