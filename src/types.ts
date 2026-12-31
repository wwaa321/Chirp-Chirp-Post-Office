/**
 * 啾啾邮局插件类型定义
 */

// ==================== 认证相关 ====================

export type EmailProvider = '163' | '126' | 'qq';

export interface EmailProviderConfig {
	name: string;
	imap: {
		host: string;
		port: number;
		tls: boolean;
	};
	smtp: {
		host: string;
		port: number;
		secure: boolean;
		starttls?: boolean;
	};
	authType: 'oauth' | 'password';
}

// ==================== 加密相关 ====================

export interface KeyPair {
	publicKey: string;
	privateKey: string;
}

// ==================== 好友相关 ====================

export interface Friend {
	id: string;
	nickname: string;
	email: string;
	publicKey: string;
}

// ==================== 邮件相关 ====================

export interface Email {
	messageId: string;
	from: string;
	subject: string;
	body: string;
	date: Date;
}

// ==================== 队列相关 ====================

export interface QueuedChirp {
	id: string;
	recipientEmail: string;
	recipientNickname: string;
	noteTitle: string;
	encryptedContent: string;
	enqueuedAt: number;
	retryCount: number;
}

// ==================== 历史记录相关 ====================

export type SendStatus = 'success' | 'failed' | 'queued';

export interface SendRecord {
	timestamp: number;
	recipientNickname: string;
	recipientEmail: string;
	noteTitle: string;
	status: SendStatus;
}

export interface ReceivedChirpRecord {
	/** 发送者昵称或邮箱地址 */
	senderName: string;
	/** 笔记标题 */
	noteTitle: string;
	/** 接收时间戳（毫秒） */
	timestamp: number;
}

// ==================== 啾啾消息格式 ====================

export interface ChirpMessage {
	version: string;
	senderEmail: string;
	timestamp: number;
	note: {
		title: string;
		content: string;
	};
}

// ==================== 插件数据结构 ====================

export interface PluginData {
	// 认证信息
	auth: {
		provider: EmailProvider | null;
		email: string;
		password?: string; // 应用专用密码/授权码
	};
	
	// 加密密钥
	crypto: {
		publicKey: string;
		privateKey: string; // 明文保存，仅限本地 data.json
	};
	
	// 好友列表
	friends: Friend[];
	
	// 发送历史
	sendHistory: SendRecord[];
	
	// 发送队列
	sendQueue: QueuedChirp[];
	
	// 已处理消息
	processedMessageIds: string[];
	failedMessageIds: string[];
	
	// 配置
	settings: {
		pollingInterval: number; // 分钟
		deleteAfterProcess: boolean; // 是否删除已处理邮件
		inboxFolder: string; // 收件箱文件夹路径
		showWelcome: boolean; // 是否显示欢迎页面
	};
}

// ==================== 插件设置 ====================

export interface PluginSettings {
	pollingInterval: number;
	deleteAfterProcess: boolean;
	inboxFolder: string;
	showWelcome: boolean;
}

// ==================== 错误类型 ====================

export enum ErrorType {
	// 认证错误
	AUTH_FAILED = 'AUTH_FAILED',
	AUTH_TIMEOUT = 'AUTH_TIMEOUT',
	TOKEN_EXPIRED = 'TOKEN_EXPIRED',
	
	// 网络错误
	NETWORK_ERROR = 'NETWORK_ERROR',
	SMTP_ERROR = 'SMTP_ERROR',
	IMAP_ERROR = 'IMAP_ERROR',
	
	// 加密错误
	ENCRYPTION_FAILED = 'ENCRYPTION_FAILED',
	DECRYPTION_FAILED = 'DECRYPTION_FAILED',
	INVALID_KEY = 'INVALID_KEY',
	
	// 数据错误
	INVALID_EMAIL = 'INVALID_EMAIL',
	INVALID_JSON = 'INVALID_JSON',
	STORAGE_ERROR = 'STORAGE_ERROR',
	
	// 业务错误
	RATE_LIMIT_EXCEEDED = 'RATE_LIMIT_EXCEEDED',
	FRIEND_NOT_FOUND = 'FRIEND_NOT_FOUND',
}

export class ChirpError extends Error {
	type: ErrorType;
	details?: any;
	
	constructor(type: ErrorType, message: string, details?: any) {
		super(message);
		this.type = type;
		this.details = details;
		this.name = 'ChirpError';
	}
}
