/**
 * 存储模块
 * 负责 data.json 的读写和数据管理
 */

import { Plugin } from 'obsidian';
import { PluginData, Friend, SendRecord, ChirpError, ErrorType } from '../types';
import { validateEmail } from '../utils';

export interface IStorageModule {
	loadData(): Promise<PluginData>;
	saveData(data: PluginData): Promise<void>;
	
	// 好友管理
	addFriend(friend: Friend): Promise<void>;
	updateFriend(id: string, friend: Friend): Promise<void>;
	deleteFriend(id: string): Promise<void>;
	getFriends(): Friend[];
	getFriendByEmail(email: string): Friend | undefined;
	
	// 历史记录
	addSendHistory(record: SendRecord): Promise<void>;
	getSendHistory(): SendRecord[];
	
	// 消息ID追踪
	addProcessedMessageId(messageId: string): Promise<void>;
	isMessageProcessed(messageId: string): boolean;
	addFailedMessageId(messageId: string): Promise<void>;
	isMessageFailed(messageId: string): boolean;
}

export class StorageModule implements IStorageModule {
	private plugin: Plugin;
	private data: PluginData;
	private debouncedSave: () => void;
	private saveTimer: NodeJS.Timeout | null = null;
	private hasPendingSave: boolean = false;

	constructor(plugin: Plugin, initialData: PluginData) {
		this.plugin = plugin;
		this.data = initialData;
		
		// 创建防抖保存函数（1秒延迟），支持在卸载前通过 flush() 立即落盘
		this.debouncedSave = () => {
			this.hasPendingSave = true;
			if (this.saveTimer) {
				clearTimeout(this.saveTimer);
			}
			this.saveTimer = setTimeout(() => {
				this.saveTimer = null;
				this.hasPendingSave = false;
				// 异步保存失败在此处兜底，避免未处理的 Promise rejection
				this.saveDataImmediate().catch(error => {
					console.error('保存数据失败:', error);
				});
			}, 1000);
		};
	}

	/**
	 * 立即执行尚未落盘的防抖保存（卸载前调用）
	 */
	async flush(): Promise<void> {
		if (!this.hasPendingSave) {
			return;
		}
		if (this.saveTimer) {
			clearTimeout(this.saveTimer);
			this.saveTimer = null;
		}
		this.hasPendingSave = false;
		await this.saveDataImmediate();
	}

	/**
	 * 加载数据
	 */
	async loadData(): Promise<PluginData> {
		try {
			const loadedData = await this.plugin.loadData();
			if (loadedData) {
				this.data = loadedData;
			}
			return this.data;
		} catch (error) {
			console.error('加载数据失败:', error);
			throw new ChirpError(
				ErrorType.STORAGE_ERROR,
				'加载数据失败',
				error
			);
		}
	}

	/**
	 * 保存数据（防抖）
	 */
	async saveData(data: PluginData): Promise<void> {
		this.data = data;
		this.debouncedSave();
	}

	/**
	 * 立即保存数据
	 */
	private async saveDataImmediate(): Promise<void> {
		try {
			await this.plugin.saveData(this.data);
		} catch (error) {
			console.error('保存数据失败:', error);
			throw new ChirpError(
				ErrorType.STORAGE_ERROR,
				'保存数据失败',
				error
			);
		}
	}

	/**
	 * 获取当前数据
	 */
	getData(): PluginData {
		return this.data;
	}

	// ==================== 好友管理 ====================

	/**
	 * 添加好友
	 */
	async addFriend(friend: Friend): Promise<void> {
		// 验证邮箱格式
		if (!validateEmail(friend.email)) {
			throw new ChirpError(
				ErrorType.INVALID_EMAIL,
				'邮箱地址格式无效'
			);
		}

		// 检查是否已存在
		const existing = this.data.friends.find(f => f.email === friend.email);
		if (existing) {
			throw new ChirpError(
				ErrorType.STORAGE_ERROR,
				'该邮箱地址已存在'
			);
		}

		// 添加好友
		this.data.friends.push(friend);
		await this.saveData(this.data);
	}

	/**
	 * 更新好友
	 */
	async updateFriend(id: string, friend: Friend): Promise<void> {
		// 验证邮箱格式
		if (!validateEmail(friend.email)) {
			throw new ChirpError(
				ErrorType.INVALID_EMAIL,
				'邮箱地址格式无效'
			);
		}

		const index = this.data.friends.findIndex(f => f.id === id);
		if (index === -1) {
			throw new ChirpError(
				ErrorType.FRIEND_NOT_FOUND,
				'好友不存在'
			);
		}

		// 检查邮箱是否与其他好友冲突
		const emailConflict = this.data.friends.find(
			f => f.id !== id && f.email === friend.email
		);
		if (emailConflict) {
			throw new ChirpError(
				ErrorType.STORAGE_ERROR,
				'该邮箱地址已被其他好友使用'
			);
		}

		this.data.friends[index] = friend;
		await this.saveData(this.data);
	}

	/**
	 * 删除好友
	 */
	async deleteFriend(id: string): Promise<void> {
		const index = this.data.friends.findIndex(f => f.id === id);
		if (index === -1) {
			throw new ChirpError(
				ErrorType.FRIEND_NOT_FOUND,
				'好友不存在'
			);
		}

		this.data.friends.splice(index, 1);
		await this.saveData(this.data);
	}

	/**
	 * 获取好友列表
	 */
	getFriends(): Friend[] {
		return [...this.data.friends];
	}

	/**
	 * 根据邮箱查找好友
	 */
	getFriendByEmail(email: string): Friend | undefined {
		return this.data.friends.find(f => f.email === email);
	}

	// ==================== 历史记录 ====================

	/**
	 * 添加发送历史
	 */
	async addSendHistory(record: SendRecord): Promise<void> {
		this.data.sendHistory.unshift(record); // 添加到开头
		
		// 限制历史记录数量（保留最近1000条）
		if (this.data.sendHistory.length > 1000) {
			this.data.sendHistory = this.data.sendHistory.slice(0, 1000);
		}
		
		await this.saveData(this.data);
	}

	/**
	 * 获取发送历史
	 */
	getSendHistory(): SendRecord[] {
		return [...this.data.sendHistory];
	}

	// ==================== 消息ID追踪 ====================

	/**
	 * 添加已处理消息ID
	 */
	async addProcessedMessageId(messageId: string): Promise<void> {
		if (!this.data.processedMessageIds.includes(messageId)) {
			this.data.processedMessageIds.push(messageId);
			
			// 限制数量（保留最近5000条）
			if (this.data.processedMessageIds.length > 5000) {
				this.data.processedMessageIds = this.data.processedMessageIds.slice(-5000);
			}
			
			await this.saveData(this.data);
		}
	}

	/**
	 * 检查消息是否已处理
	 */
	isMessageProcessed(messageId: string): boolean {
		return this.data.processedMessageIds.includes(messageId);
	}

	/**
	 * 添加失败消息ID
	 */
	async addFailedMessageId(messageId: string): Promise<void> {
		if (!this.data.failedMessageIds.includes(messageId)) {
			this.data.failedMessageIds.push(messageId);
			
			// 限制数量（保留最近1000条）
			if (this.data.failedMessageIds.length > 1000) {
				this.data.failedMessageIds = this.data.failedMessageIds.slice(-1000);
			}
			
			await this.saveData(this.data);
		}
	}

	/**
	 * 检查消息是否失败
	 */
	isMessageFailed(messageId: string): boolean {
		return this.data.failedMessageIds.includes(messageId);
	}
}
