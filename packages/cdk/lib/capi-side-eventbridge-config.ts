import { GuParameter, GuStack } from '@guardian/cdk/lib/constructs/core';
import type { GuStackProps } from '@guardian/cdk/lib/constructs/core';
import { aws_events_targets } from 'aws-cdk-lib';
import type { App } from 'aws-cdk-lib';
import { EventBus, Rule } from 'aws-cdk-lib/aws-events';
import { Role, ServicePrincipal } from 'aws-cdk-lib/aws-iam';

interface FrontendAccountEventbridgeConnectionProps extends GuStackProps {
	crierRelayRoleName: string;
}

export class FrontendAccountEventbridgeConnection extends GuStack {
	constructor(
		scope: App,
		name: string,
		props: FrontendAccountEventbridgeConnectionProps,
	) {
		super(scope, name, props);

		//This needs to be manually configured by the related crier-eventbridge stack in Frontend account
		const targetEventBusParam = new GuParameter(this, 'FrontendEBParam', {
			fromSSM: true,
			default: `/${this.stage}/${this.stack}/${this.app}/frontend-eventbus-arn`,
		});

		const sourceEventBus = EventBus.fromEventBusName(
			this,
			'capiEB',
			`crier-eventbus-content-api-crier-v2-${this.stage}`,
		);
		const targetEventBus = EventBus.fromEventBusArn(
			this,
			'FrontendEB',
			targetEventBusParam.valueAsString,
		);
		const relayRole = new Role(this, 'CrierRelayRole', {
			roleName: props.crierRelayRoleName,
			assumedBy: new ServicePrincipal('events.amazonaws.com'),
		});
		new Rule(this, 'FrontendBusConnection', {
			eventBus: sourceEventBus,
			description: `Relay Crier events to the Frontend account event bus ${this.stage}`,
			eventPattern: { source: ['crier'] },
			targets: [
				new aws_events_targets.EventBus(targetEventBus, { role: relayRole }),
			],
		});
	}
}
