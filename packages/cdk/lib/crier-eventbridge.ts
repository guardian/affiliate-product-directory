import type { GuStack } from '@guardian/cdk/lib/constructs/core';
import { GuParameter } from '@guardian/cdk/lib/constructs/core';
import { ArnFormat, Stack } from 'aws-cdk-lib';
import { EventBus } from 'aws-cdk-lib/aws-events';
import {
	AnyPrincipal,
	ArnPrincipal,
	Effect,
	PolicyStatement,
} from 'aws-cdk-lib/aws-iam';
import { Key } from 'aws-cdk-lib/aws-kms';
import { StringParameter } from 'aws-cdk-lib/aws-ssm';
import { Construct } from 'constructs';

export class CrierEventbridge extends Construct {
	public crierEventBusName: string;
	constructor(
		scope: GuStack,
		name: string,
		props: { crierRelayRoleName: string },
	) {
		super(scope, name);

		const capiAccountNumber = new GuParameter(scope, 'CapiAcctParam', {
			fromSSM: true,
			type: 'String',
			default: `/${scope.stage}/${scope.stack}/${scope.app}/capiAccountNumber`,
		});
		const relayRoleArn = Stack.of(this).formatArn({
			service: 'iam',
			region: '',
			account: capiAccountNumber.valueAsString,
			resource: 'role',
			resourceName: props.crierRelayRoleName,
			arnFormat: ArnFormat.SLASH_RESOURCE_NAME,
		});

		const encryptionKey = new Key(this, 'EncKey');

		const bus = new EventBus(this, 'Events', {
			kmsKey: encryptionKey,
			eventBusName: `publication-events-${scope.stage}`,
			description: `Picks up events from Content API (crier) LIVE ${scope.stage} and makes them available to Frontend`,
		});

		bus.addToResourcePolicy(
			new PolicyStatement({
				sid: `CrierRelayAllow${scope.stage}`,
				effect: Effect.ALLOW,
				principals: [new ArnPrincipal(relayRoleArn)],
				actions: ['events:PutEvents'],
				resources: [bus.eventBusArn],
			}),
		);
		bus.addToResourcePolicy(
			new PolicyStatement({
				sid: `DenyOtherCrierPublishers${scope.stage}`,
				effect: Effect.DENY,
				principals: [new AnyPrincipal()],
				actions: ['events:PutEvents'],
				resources: [bus.eventBusArn],
				conditions: {
					StringEquals: { 'events:source': 'crier' },
					ArnNotEquals: { 'aws:PrincipalArn': relayRoleArn },
				},
			}),
		);

		new StringParameter(this, 'OutputBusName', {
			parameterName: `/${scope.stage}/frontend/frontend-shared-infra/crier-event-bus`,
			stringValue: bus.eventBusName,
		});
		this.crierEventBusName = bus.eventBusName;
	}
}
