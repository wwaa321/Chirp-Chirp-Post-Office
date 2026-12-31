/**
 * 邮件模块
 * 在插件进程内直接调用邮件处理逻辑（SMTP 发送 / IMAP、POP3 接收）
 * 不再依赖本地 HTTP 代理服务
 */

import { Email, EmailProvider, ChirpError, ErrorType } from '../types';
import MailHandler from '../mail/mail-handler';

export interface IMailModule {
	// 连接测试（收信按服务商实际协议：163/126 测 POP3，QQ 测 IMAP）
	testReceiveConnection(email: string, password: string, provider: EmailProvider): Promise<boolean>;
	testSMTPConnection(email: string, password: string, provider: EmailProvider): Promise<boolean>;
	
	// 发送
	sendEmail(to: string, subject: string, body: string, from?: string, provider?: EmailProvider, credentials?: any): Promise<void>;
	
	// 接收
	fetchUnreadEmails(email: string, password: string, provider: EmailProvider, friendEmails?: string[]): Promise<Email[]>;
	markAsReadBatch(messageIds: string[], email: string, password: string, provider: EmailProvider): Promise<void>;
	
	// 连接管理
	disconnect(): Promise<void>;
}

export class MailModule implements IMailModule {
	/**
	 * 将邮件库抛出的原始错误归类为统一的 ChirpError
	 * 保证上层（入队判断、错误提示）依赖的错误类型稳定
	 */
	private toChirpError(error: any, fallbackType: ErrorType): ChirpError {
		if (error instanceof ChirpError) {
			return error;
		}

		const code = String(error?.code || '');
		const message = String(error?.message || '邮件操作失败');

		// 认证类错误（nodemailer EAUTH / POP3、IMAP 认证失败文本）
		if (code === 'EAUTH' || /EAUTH|认证失败|授权码|authentication\s*failed|authenticationfailed|invalid credentials|login failed/i.test(message)) {
			return new ChirpError(ErrorType.AUTH_FAILED, message, error);
		}

		// 网络类错误（超时、DNS 解析失败、端口不可达、连接被重置等）
		const networkCodes = [
			'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN',
			'EHOSTUNREACH', 'ENETUNREACH', 'ESOCKET', 'ECONNABORTED', 'EDNS'
		];
		if (networkCodes.includes(code) || /timed?\s?out|timeout|getaddrinfo|socket hang up|网络|超时/i.test(message)) {
			return new ChirpError(ErrorType.NETWORK_ERROR, message, error);
		}

		return new ChirpError(fallbackType, message, error);
	}

	/**
	 * 测试收信连接
	 * 163 / 126 实际使用 POP3 收信，QQ 使用 IMAP；测试协议需与实际收信协议一致
	 */
	async testReceiveConnection(email: string, password: string, provider: EmailProvider): Promise<boolean> {
		try {
			if (MailHandler.isPOP3Provider(provider)) {
				await MailHandler.testPOP3(email, password, provider);
			} else {
				await MailHandler.testIMAP(email, password, provider);
			}
			return true;
		} catch (error: any) {
			console.error('收信连接测试失败:', error);
			throw this.toChirpError(error, ErrorType.IMAP_ERROR);
		}
	}

	/**
	 * 测试 SMTP 连接
	 */
	async testSMTPConnection(email: string, password: string, provider: EmailProvider): Promise<boolean> {
		try {
			await MailHandler.testSMTP(email, password, provider);
			return true;
		} catch (error: any) {
			console.error('SMTP 连接测试失败:', error);
			throw this.toChirpError(error, ErrorType.SMTP_ERROR);
		}
	}

	/**
	 * 发送邮件
	 */
	async sendEmail(to: string, subject: string, body: string, from?: string, provider?: EmailProvider, credentials?: any): Promise<void> {
		try {
			await MailHandler.sendEmail(to, subject, body, {
				email: credentials?.email || from,
				password: credentials?.password,
				provider: credentials?.provider || provider
			});
			console.log('邮件发送成功');
		} catch (error: any) {
			console.error('邮件发送失败:', error);
			throw this.toChirpError(error, ErrorType.SMTP_ERROR);
		}
	}

	/**
	 * 获取未读邮件
	 */
	async fetchUnreadEmails(email: string, password: string, provider: EmailProvider, friendEmails?: string[]): Promise<Email[]> {
		try {
			const emails = await MailHandler.fetchEmails(
				{ email, password, provider },
				friendEmails || []
			);
			return emails || [];
		} catch (error: any) {
			console.error('获取邮件失败:', error);
			throw this.toChirpError(error, ErrorType.IMAP_ERROR);
		}
	}

	/**
	 * 批量标记邮件为已读（共用一条连接；POP3 服务商自动跳过）
	 */
	async markAsReadBatch(messageIds: string[], email: string, password: string, provider: EmailProvider): Promise<void> {
		try {
			await MailHandler.markAsReadBatch(messageIds, {
				email,
				password,
				provider
			});
		} catch (error: any) {
			console.error('标记已读失败:', error);
			throw this.toChirpError(error, ErrorType.IMAP_ERROR);
		}
	}

	/**
	 * 断开连接（进程内连接均为短连接，无需额外操作）
	 */
	async disconnect(): Promise<void> {
		console.log('邮件模块已卸载');
	}
}
