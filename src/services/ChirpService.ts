/**
 * 啾啾服务
 * 负责啾啾的发送和接收业务逻辑
 */

import { TFile, Notice } from 'obsidian';
import ChirpChirpPlugin from '../main';
import { ChirpMessage, Friend, ChirpError, ErrorType, QueuedChirp, ReceivedChirpRecord } from '../types';
import { CHIRP_VERSION, EMAIL_SUBJECT_PREFIX } from '../constants';
import { generateId, sanitizePathSegment } from '../utils';

export class ChirpService {
	private plugin: ChirpChirpPlugin;

	constructor(plugin: ChirpChirpPlugin) {
		this.plugin = plugin;
	}

	/**
	 * 发送啾啾
	 */
	async sendChirp(file: TFile, friend: Friend): Promise<void> {
		try {
			// 1. 读取笔记内容
			const content = await this.plugin.app.vault.read(file);

			// 2. 打包成 ChirpMessage
			const chirpMessage: ChirpMessage = {
				version: CHIRP_VERSION,
				senderEmail: this.plugin.data.auth.email,
				timestamp: Date.now(),
				note: {
					title: file.basename,
					content: content
				}
			};

			// 3. 序列化为 JSON
			const messageJson = JSON.stringify(chirpMessage);

			// 4. 使用好友的公钥加密
			const encryptedMessage = await this.plugin.cryptoModule.encryptMessage(
				messageJson,
				friend.publicKey
			);

			// 5. 构建邮件主题和正文
			const subject = `${EMAIL_SUBJECT_PREFIX} 来自 ${this.getSenderNickname()} 的啾啾`;
			const body = encryptedMessage;

			// 6. 发送邮件
			await this.plugin.mailModule.sendEmail(
				friend.email,
				subject,
				body,
				this.plugin.data.auth.email,
				this.plugin.data.auth.provider!,
				{
					email: this.plugin.data.auth.email,
					password: this.plugin.data.auth.password,
					provider: this.plugin.data.auth.provider
				}
			);

			// 7. 记录发送历史
			await this.plugin.storageModule.addSendHistory({
				timestamp: Date.now(),
				recipientNickname: friend.nickname,
				recipientEmail: friend.email,
				noteTitle: file.basename,
				status: 'success'
			});

			// 8. 显示成功通知
			new Notice(`啾啾已发送给 ${friend.nickname}！`);

			console.log('啾啾发送成功:', {
				to: friend.email,
				note: file.basename
			});

		} catch (error: any) {
			console.error('发送啾啾失败:', error);

			// 记录失败历史
			await this.plugin.storageModule.addSendHistory({
				timestamp: Date.now(),
				recipientNickname: friend.nickname,
				recipientEmail: friend.email,
				noteTitle: file.basename,
				status: 'failed'
			});

			// 处理不同类型的错误
			if (error.type === ErrorType.NETWORK_ERROR) {
				// 网络错误 - 加入发送队列
				await this.addToSendQueue(file, friend);
				new Notice('网络连接失败，啾啾已加入发送队列');
			} else if (error.type === ErrorType.ENCRYPTION_FAILED) {
				new Notice('加密失败，请检查好友公钥');
			} else if (error.type === ErrorType.AUTH_FAILED) {
				new Notice('认证失败，请检查邮箱配置');
			} else {
				new Notice('发送失败: ' + (error.message || '未知错误'));
			}

			throw error;
		}
	}

	/**
	 * 将失败的啾啾加入发送队列
	 */
	private async addToSendQueue(file: TFile, friend: Friend, encryptedContent?: string): Promise<void> {
		// 如果没有提供加密内容，需要重新加密
		let encrypted = encryptedContent;
		if (!encrypted) {
			const content = await this.plugin.app.vault.read(file);
			const chirpMessage: ChirpMessage = {
				version: CHIRP_VERSION,
				senderEmail: this.plugin.data.auth.email,
				timestamp: Date.now(),
				note: {
					title: file.basename,
					content: content
				}
			};
			const messageJson = JSON.stringify(chirpMessage);
			encrypted = await this.plugin.cryptoModule.encryptMessage(messageJson, friend.publicKey);
		}

		await this.plugin.queueModule.enqueue({
			id: generateId(),
			recipientEmail: friend.email,
			recipientNickname: friend.nickname,
			noteTitle: file.basename,
			encryptedContent: encrypted,
			enqueuedAt: Date.now(),
			retryCount: 0
		});
	}

	/**
	 * 获取发件人昵称（从邮箱地址提取）
	 */
	private getSenderNickname(): string {
		const email = this.plugin.data.auth.email;
		if (!email) return '未知';

		// 从邮箱地址提取用户名部分
		const username = email.split('@')[0];
		return username;
	}

	/**
	 * 从队列发送啾啾
	 */
	async sendFromQueue(queueItem: QueuedChirp): Promise<void> {
		try {
			// 构建邮件主题和正文
			const subject = `${EMAIL_SUBJECT_PREFIX} 来自 ${this.getSenderNickname()} 的啾啾`;
			const body = queueItem.encryptedContent;

			// 发送邮件
			await this.plugin.mailModule.sendEmail(
				queueItem.recipientEmail,
				subject,
				body,
				this.plugin.data.auth.email,
				this.plugin.data.auth.provider!,
				{
					email: this.plugin.data.auth.email,
					password: this.plugin.data.auth.password,
					provider: this.plugin.data.auth.provider
				}
			);

			// 更新发送历史为成功
			await this.plugin.storageModule.addSendHistory({
				timestamp: Date.now(),
				recipientNickname: queueItem.recipientNickname,
				recipientEmail: queueItem.recipientEmail,
				noteTitle: queueItem.noteTitle,
				status: 'success'
			});

			console.log('队列啾啾发送成功:', queueItem.id);
		} catch (error) {
			console.error('队列啾啾发送失败:', error);
			throw error;
		}
	}

	/**
	 * 处理发送队列
	 * 返回处理结果汇总，便于界面反馈真实的成功/失败数量
	 */
	async processQueue(): Promise<{ success: number; failed: number }> {
		return await this.plugin.queueModule.processQueue(async (item) => {
			await this.sendFromQueue(item);
		});
	}

	/**
	 * 接收并处理啾啾
	 * 注意：失败时向上抛出异常，由轮询模块统一负责退避与提示，避免重复通知
	 */
	async receiveChirps(): Promise<void> {
		console.log('开始检查新啾啾...');

		// 没有私钥时无法解密任何来信，属于可重试状态，向上抛出交由轮询模块提示
		if (!this.plugin.data.crypto.privateKey) {
			throw new ChirpError(ErrorType.INVALID_KEY, '尚未生成密钥对，无法解密收到的啾啾');
		}

		// 1. 获取好友邮箱列表
		const friendEmails = this.plugin.data.friends.map(f => f.email);

		// 2. 获取未读邮件
		const emails = await this.plugin.mailModule.fetchUnreadEmails(
			this.plugin.data.auth.email,
			this.plugin.data.auth.password || '',
			this.plugin.data.auth.provider!,
			friendEmails
		);

		console.log(`找到 ${emails.length} 封未读啾啾`);

		// 3. 处理每封邮件，收集成功处理的记录与需要标记已读的 Message-ID
		const receivedRecords: ReceivedChirpRecord[] = [];
		const messageIdsToMarkRead: string[] = [];
		for (const email of emails) {
			const record = await this.processReceivedEmail(email, messageIdsToMarkRead);
			if (record) {
				receivedRecords.push(record);
			}
		}

		// 4. 本批次共用一次连接批量标记已读（POP3 由邮件层自动跳过）
		if (messageIdsToMarkRead.length > 0) {
			try {
				await this.plugin.mailModule.markAsReadBatch(
					messageIdsToMarkRead,
					this.plugin.data.auth.email,
					this.plugin.data.auth.password || '',
					this.plugin.data.auth.provider!
				);
			} catch (markError) {
				// 标记已读失败不影响已完成的接收流程
				console.log('批量标记已读失败（POP3 不支持此操作）:', markError);
			}
		}

		// 只有实际处理了新邮件才显示通知和写入日志
		if (receivedRecords.length > 0) {
			new Notice(`收到 ${receivedRecords.length} 封新啾啾！`);
			
			// 写入接收记录文件
			await this.plugin.receiveLogger.logReceivedChirps(receivedRecords);
		}
	}

	/**
	 * 处理单封接收的邮件
	 * @param messageIdsToMarkRead 需要标记已读的 Message-ID 收集数组（由外层统一批量标记）
	 * @returns 如果成功处理返回接收记录对象，否则返回 null
	 */
	private async processReceivedEmail(email: any, messageIdsToMarkRead: string[]): Promise<ReceivedChirpRecord | null> {
		const messageId = email.messageId;

		try {
			// 11.1 防重复机制：检查是否已处理
			if (this.plugin.data.processedMessageIds.includes(messageId)) {
				console.log(`邮件 ${messageId} 已处理，跳过`);
				return null; // 已处理过，返回 null
			}

			// 检查是否在失败列表中
			if (this.plugin.data.failedMessageIds.includes(messageId)) {
				console.log(`邮件 ${messageId} 之前处理失败，跳过`);
				return null; // 之前失败过，返回 null
			}

			// 11.2 解密和解析
			console.log(`处理邮件: ${messageId}`);

			// 解密邮件正文
			const decryptedJson = await this.plugin.cryptoModule.decryptMessage(
				email.body,
				this.plugin.data.crypto.privateKey
			);

			// 解析 ChirpMessage JSON（解析异常统一包装成 INVALID_JSON，便于按永久失败处理）
			let chirpMessage: ChirpMessage;
			try {
				chirpMessage = JSON.parse(decryptedJson);
			} catch (parseError) {
				throw new ChirpError(ErrorType.INVALID_JSON, '啾啾消息不是有效的 JSON', parseError);
			}

			// 验证消息格式
			if (!chirpMessage.note || !chirpMessage.note.title || !chirpMessage.note.content) {
				throw new ChirpError(ErrorType.INVALID_JSON, '啾啾消息格式无效');
			}

			// 查找发件人信息
			const sender = this.plugin.data.friends.find(f => f.email === email.from);
			const senderName = sender ? sender.nickname : email.from;

			// 11.3 创建笔记
			await this.createChirpNote(chirpMessage, sender ? sender.nickname : email.from.split('@')[0]);

			// 11.4 接收成功处理
			// 标记已读由外层统一批量执行（仅 IMAP 有效，POP3 由邮件层跳过）
			messageIdsToMarkRead.push(messageId);

			// 记录已处理的 Message-ID
			await this.plugin.storageModule.addProcessedMessageId(messageId);

			console.log(`啾啾处理成功: ${chirpMessage.note.title}`);

			// 返回接收记录
			return {
				senderName: senderName,
				noteTitle: chirpMessage.note.title,
				timestamp: Date.now()
			};

		} catch (error: any) {
			// 11.5 解密失败处理
			console.error(`处理邮件 ${messageId} 失败:`, error);

			// 仅把确定的永久性失败（解密/格式问题）写入失败列表并标记已读；
			// 临时性错误（如 IO 异常）保留下一轮重试机会，避免邮件被永久拉黑
			const isPermanentFailure =
				error instanceof ChirpError &&
				(error.type === ErrorType.DECRYPTION_FAILED || error.type === ErrorType.INVALID_JSON);

			if (error?.type === ErrorType.DECRYPTION_FAILED) {
				new Notice(`解密失败：可能不是发给你的啾啾`);
			} else if (error?.type === ErrorType.INVALID_JSON) {
				new Notice(`啾啾格式错误`);
			} else {
				new Notice(`处理失败: ${error?.message || '未知错误'}`);
			}

			if (isPermanentFailure) {
				// 记录永久失败的 Message-ID
				await this.plugin.storageModule.addFailedMessageId(messageId);
				// 永久失败邮件交给外层统一标记已读，避免重复处理（POP3 由邮件层跳过）
				messageIdsToMarkRead.push(messageId);
			}

			return null; // 处理失败，返回 null
		}
	}

	/**
	 * 创建啾啾笔记
	 */
	private async createChirpNote(chirpMessage: ChirpMessage, senderNickname: string): Promise<void> {
		// 净化昵称与标题，防止来信内容包含 / \ .. 等字符造成异常目录、写入越界或 Windows 创建失败
		const safeSenderName = sanitizePathSegment(senderNickname, '未知好友');
		const safeTitle = sanitizePathSegment(chirpMessage.note.title, '未命名笔记');

		// 确定保存路径：/啾啾邮局/来自[昵称]的信/
		const inboxFolder = (this.plugin.data.settings.inboxFolder || '').trim() || '啾啾邮局';
		const folderPath = `${inboxFolder}/来自${safeSenderName}的信`;

		// 确保文件夹存在
		const folder = this.plugin.app.vault.getAbstractFileByPath(folderPath);
		if (!folder) {
			await this.plugin.app.vault.createFolder(folderPath);
		}

		// 生成文件名（避免重复）
		let fileName = safeTitle;
		let filePath = `${folderPath}/${fileName}.md`;
		let counter = 1;

		// 如果文件已存在，添加序号
		while (this.plugin.app.vault.getAbstractFileByPath(filePath)) {
			fileName = `${safeTitle} (${counter})`;
			filePath = `${folderPath}/${fileName}.md`;
			counter++;
		}

		// 创建笔记文件
		await this.plugin.app.vault.create(filePath, chirpMessage.note.content);

		console.log(`笔记已创建: ${filePath}`);
	}
}
