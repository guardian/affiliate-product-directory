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
			// The routes are added below, each with its authoriser.
			proxy: false,
		},
	});

	// Checks the Panda cookie of each request before it reaches the tool Lambda. It's built
	// into the tool's zip.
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
	// Results are cached for the cookie, so a page's files and reloads don't each call the
	// authoriser. A cookie that expires gets through for at most this long, to the Lambda,
	// which checks every request itself. With caching, API Gateway rejects a request without
	// a Cookie header itself, as UNAUTHORIZED, without calling the authoriser.
	const authorizerOptions = {
		handler: authorizerLambda,
		identitySources: [IdentitySource.header('Cookie')],
		resultsCacheTtl: Duration.minutes(5),
	};
	// For the pages: the authoriser rejects a logged-out request, which API Gateway
	// redirects to the login page.
	const pageAuthorizer = new RequestAuthorizer(
		scope,
		'AffiliateProductsToolPandaAuthorizer',
		authorizerOptions,
	);
	// For the API and the embed: the authoriser denies a logged-out request, which API
	// Gateway answers with a 401, as the client's fetches can't follow a redirect and
	// Composer's frame can't show the login page. It has its own cache, so that a Deny cached
	// for a cookie doesn't answer that cookie's page requests too.
	const noRedirectAuthorizer = new RequestAuthorizer(
		scope,
		'AffiliateProductsToolNoRedirectPandaAuthorizer',
		authorizerOptions,
	);

	// Every route of the tool Lambda. Any other path or method is answered by API Gateway with
	// a 404, without calling the Lambda, so a new route in the server's app.ts needs a line
	// here too. Local runs have no gateway, so a route missing here only shows once deployed.
	const routes: Array<{
		path: string;
		methods: string[];
		authorizer: RequestAuthorizer;
	}> = [
		{ path: '/', methods: ['GET'], authorizer: pageAuthorizer },
		{ path: '/assets/{proxy+}', methods: ['GET'], authorizer: pageAuthorizer },
		{ path: '/favicon.ico', methods: ['GET'], authorizer: pageAuthorizer },
		{ path: '/favicon.svg', methods: ['GET'], authorizer: pageAuthorizer },
		{ path: '/embed', methods: ['GET'], authorizer: noRedirectAuthorizer },
		{ path: '/api/auth', methods: ['GET'], authorizer: noRedirectAuthorizer },
		{
			path: '/api/articles',
			methods: ['GET'],
			authorizer: noRedirectAuthorizer,
		},
		{
			path: '/api/links.csv',
			methods: ['GET'],
			authorizer: noRedirectAuthorizer,
		},
		{
			path: '/api/manualOverride',
			methods: ['POST', 'DELETE'],
			authorizer: noRedirectAuthorizer,
		},
		{
			path: '/api/preview',
			methods: ['POST'],
			authorizer: noRedirectAuthorizer,
		},
		{
			path: '/api/embed/products',
			methods: ['POST'],
			authorizer: noRedirectAuthorizer,
		},
	];
	const { api } = toolLambda;
	for (const { path, methods, authorizer } of routes) {
		const resource = api.root.resourceForPath(path);
		for (const method of methods) {
			resource.addMethod(method, undefined, { authorizer });
		}
	}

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
	// The body is the one the Lambda sends, though the client only checks the status.
	api.addGatewayResponse('AccessDeniedUnauthenticated', {
		type: ResponseType.ACCESS_DENIED,
		statusCode: '401',
		templates: {
			'application/json': JSON.stringify({ error: 'Not authenticated' }),
		},
	});
	// API Gateway's answer to a path or method with no route, which is otherwise a 403
	// "Missing Authentication Token".
	api.addGatewayResponse('MissingRouteNotFound', {
		type: ResponseType.MISSING_AUTHENTICATION_TOKEN,
		statusCode: '404',
		templates: {
			'application/json': JSON.stringify({ error: 'Not found' }),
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
