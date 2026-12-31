/**
 * 啾啾邮局常量定义
 */

import { EmailProviderConfig } from './types';

/**
 * 邮箱服务商预配置
 */
export const EMAIL_PROVIDERS: Record<string, EmailProviderConfig> = {
	'163': {
		name: '163 邮箱',
		imap: {
			host: 'imap.163.com',
			port: 993,
			tls: true
		},
		smtp: {
			host: 'smtp.163.com',
			port: 465,
			secure: true
		},
		authType: 'password'
	},
	'126': {
		name: '126 邮箱',
		imap: {
			host: 'imap.126.com',
			port: 993,
			tls: true
		},
		smtp: {
			host: 'smtp.126.com',
			port: 465,
			secure: true
		},
		authType: 'password'
	},
	'qq': {
		name: 'QQ 邮箱',
		imap: {
			host: 'imap.qq.com',
			port: 993,
			tls: true
		},
		smtp: {
			host: 'smtp.qq.com',
			port: 587,
			secure: false,
			starttls: true
		},
		authType: 'password'
	}
};

/**
 * 啾啾消息版本
 */
export const CHIRP_VERSION = '1.0';

/**
 * 邮件主题前缀
 */
export const EMAIL_SUBJECT_PREFIX = '[ChirpChirp]';

/**
 * 速率限制
 */
export const RATE_LIMIT = {
	MAX_SENDS_PER_HOUR: 20,
	WINDOW_MS: 60 * 60 * 1000 // 1小时
};

/**
 * 轮询配置
 */
export const POLLING_CONFIG = {
	MIN_INTERVAL_MINUTES: 1,
	MAX_INTERVAL_MINUTES: 60,
	DEFAULT_INTERVAL_MINUTES: 5,
	FAILURE_BACKOFF_MINUTES: 10,
	MAX_CONSECUTIVE_FAILURES: 3
};

/**
 * 队列配置
 */
export const QUEUE_CONFIG = {
	MAX_AGE_HOURS: 24,
	MAX_RETRY_COUNT: 3
};

/**
 * 文件夹名称
 */
export const FOLDERS = {
	INBOX: '啾啾邮局',
	PROCESSED: 'ChirpChirp-Processed',
	FAILED: 'ChirpChirp-Failed'
};

/**
 * 获取邮箱服务商配置
 */
export function getProviderConfig(provider: string): EmailProviderConfig | undefined {
	return EMAIL_PROVIDERS[provider];
}

/**
 * 获取所有支持的服务商列表
 */
export function getSupportedProviders(): Array<{ id: string; name: string; authType: 'oauth' | 'password' }> {
	return Object.entries(EMAIL_PROVIDERS).map(([id, config]) => ({
		id,
		name: config.name,
		authType: config.authType
	}));
}

/**
 * 检查provider是否被支持
 */
export function isProviderSupported(provider: string): boolean {
	return provider in EMAIL_PROVIDERS;
}

/**
 * 检查provider是否为已移除的OAuth provider
 */
export function isRemovedOAuthProvider(provider: string): boolean {
	return provider === 'gmail' || provider === 'outlook';
}
