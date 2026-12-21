import { describe, expect, it } from '@jest/globals';
import { App } from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { FrontendAccountEventbridgeConnection } from './capi-side-eventbridge-config';

describe('The FrontendAccountEventbridgeConnection stack', () => {
	it('uses the supplied relay role name', () => {
		const app = new App();
		const stack = new FrontendAccountEventbridgeConnection(app, 'Relay', {
			stack: 'content-api',
			stage: 'TEST',
			app: '',
			crierRelayRoleName: 'custom-relay-role',
		});
		Template.fromStack(stack).hasResourceProperties('AWS::IAM::Role', {
			RoleName: 'custom-relay-role',
		});
	});

	it('matches the snapshot', () => {
		const app = new App();
		const stack = new FrontendAccountEventbridgeConnection(
			app,
			'FrontendAccountEventbridgeConnection-euwest-1-INFRA',
			{
				stack: 'content-api',
				stage: 'TEST',
				app: '',
				crierRelayRoleName: 'affiliate-product-directory-crier-relay-TEST',
			},
		);
		const template = Template.fromStack(stack);
		expect(template.toJSON()).toMatchSnapshot();
	});
});
