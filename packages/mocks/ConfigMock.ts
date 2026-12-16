import { jest } from '@jest/globals';
import type { Config } from '@common/config';

const defaultConfig: Config = {
	stack: 'test-stack',
	stage: 'TEST',
	app: 'test-app',
};

const mockGetConfig = jest.fn<() => unknown>();
mockGetConfig.mockImplementation(() => {
	return defaultConfig;
});

jest.unstable_mockModule('@common/config', () => {
	return {
		getConfig: mockGetConfig,
		getBucketName: jest.fn(),
		getReportBucketName: jest.fn(() => 'test-report-bucket'),
	};
});

export { mockGetConfig };
