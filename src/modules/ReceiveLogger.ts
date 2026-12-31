/**
 * 接收记录模块
 * 负责管理接收记录文件的创建和更新
 */

import { TFile } from 'obsidian';
import ChirpChirpPlugin from '../main';
import { ReceivedChirpRecord } from '../types';

export interface IReceiveLogger {
	/**
	 * 记录接收到的啾啾
	 * @param records 接收记录数组
	 */
	logReceivedChirps(records: ReceivedChirpRecord[]): Promise<void>;
}

export class ReceiveLogger implements IReceiveLogger {
	private plugin: ChirpChirpPlugin;
	private readonly LOG_FILE_NAME = '接收记录.md';

	constructor(plugin: ChirpChirpPlugin) {
		this.plugin = plugin;
	}

	/**
	 * 获取接收记录文件路径
	 */
	private getLogFilePath(): string {
		const inboxFolder = this.plugin.data.settings.inboxFolder;
		return `${inboxFolder}/${this.LOG_FILE_NAME}`;
	}

	/**
	 * 记录接收到的啾啾
	 */
	async logReceivedChirps(records: ReceivedChirpRecord[]): Promise<void> {
		if (records.length === 0) return;

		try {
			const logPath = this.getLogFilePath();
			const newEntry = this.formatLogEntry(records);

			// 检查文件是否存在
			const existingFile = this.plugin.app.vault.getAbstractFileByPath(logPath);

			if (existingFile && existingFile instanceof TFile) {
				// 文件存在，在开头插入新记录
				const existingContent = await this.plugin.app.vault.read(existingFile);
				const updatedContent = newEntry + '\n' + existingContent;
				await this.plugin.app.vault.modify(existingFile, updatedContent);
			} else {
				// 文件不存在，创建新文件
				const initialContent = this.createInitialContent(newEntry);
				
				// 确保文件夹存在
				await this.ensureFolderExists();
				
				await this.plugin.app.vault.create(logPath, initialContent);
			}

			console.log(`接收记录已更新: ${records.length} 条`);
		} catch (error) {
			console.error('写入接收记录失败:', error);
			// 不抛出错误，避免影响邮件接收流程
		}
	}

	/**
	 * 确保文件夹存在
	 */
	private async ensureFolderExists(): Promise<void> {
		const inboxFolder = this.plugin.data.settings.inboxFolder;
		const folder = this.plugin.app.vault.getAbstractFileByPath(inboxFolder);
		
		if (!folder) {
			try {
				await this.plugin.app.vault.createFolder(inboxFolder);
			} catch (error) {
				console.error('创建文件夹失败:', error);
				// 如果文件夹已存在，忽略错误
			}
		}
	}

	/**
	 * 格式化日志条目
	 */
	private formatLogEntry(records: ReceivedChirpRecord[]): string {
		const timestamp = new Date(records[0].timestamp);
		const dateStr = this.formatDateTime(timestamp);

		let entry = `## ${dateStr}\n\n`;

		for (const record of records) {
			entry += `- **${record.senderName}** → 《${record.noteTitle}》\n`;
		}

		return entry;
	}

	/**
	 * 创建初始文件内容
	 */
	private createInitialContent(firstEntry: string): string {
		return `\n${firstEntry}`;
	}

	/**
	 * 格式化日期时间
	 */
	private formatDateTime(date: Date): string {
		const year = date.getFullYear();
		const month = String(date.getMonth() + 1).padStart(2, '0');
		const day = String(date.getDate()).padStart(2, '0');
		const hours = String(date.getHours()).padStart(2, '0');
		const minutes = String(date.getMinutes()).padStart(2, '0');

		return `${year}-${month}-${day} ${hours}:${minutes}`;
	}
}
