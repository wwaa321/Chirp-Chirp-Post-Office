/**
 * 队列模块
 * 负责发送队列管理和重试逻辑
 */

import { Plugin } from 'obsidian';
import { QueuedChirp, PluginData } from '../types';
import { QUEUE_CONFIG } from '../constants';

export interface IQueueModule {
	enqueue(chirp: QueuedChirp): Promise<void>;
	dequeue(id: string): Promise<void>;
	getQueue(): QueuedChirp[];
	processQueue(sendFunction: (item: QueuedChirp) => Promise<void>): Promise<{ success: number; failed: number }>;
	cleanExpired(): Promise<void>;
}

export class QueueModule implements IQueueModule {
	private plugin: Plugin;
	private data: PluginData;

	constructor(plugin: Plugin, data: PluginData) {
		this.plugin = plugin;
		this.data = data;
	}

	/**
	 * 将啾啾加入队列
	 */
	async enqueue(chirp: QueuedChirp): Promise<void> {
		this.data.sendQueue.push(chirp);
		// @ts-ignore
		await this.plugin.saveData(this.data);
		console.log('啾啾已加入发送队列:', chirp.id);
	}

	/**
	 * 从队列中移除啾啾
	 */
	async dequeue(id: string): Promise<void> {
		const index = this.data.sendQueue.findIndex(item => item.id === id);
		if (index !== -1) {
			this.data.sendQueue.splice(index, 1);
			// @ts-ignore
			await this.plugin.saveData(this.data);
			console.log('啾啾已从队列移除:', id);
		}
	}

	/**
	 * 获取队列
	 */
	getQueue(): QueuedChirp[] {
		return [...this.data.sendQueue];
	}

	/**
	 * 处理队列（重试发送）
	 * 需要传入 ChirpService 来实际发送
	 * 返回成功/失败数量，供界面展示真实处理结果
	 */
	async processQueue(sendFunction: (item: QueuedChirp) => Promise<void>): Promise<{ success: number; failed: number }> {
		const result = { success: 0, failed: 0 };

		if (this.data.sendQueue.length === 0) {
			return result;
		}

		console.log(`处理发送队列，共 ${this.data.sendQueue.length} 项`);

		// 复制队列以避免在迭代时修改
		const queueCopy = [...this.data.sendQueue];

		for (const item of queueCopy) {
			// 检查是否超过最大重试次数
			if (item.retryCount >= QUEUE_CONFIG.MAX_RETRY_COUNT) {
				console.log(`队列项 ${item.id} 已达到最大重试次数，移除`);
				await this.dequeue(item.id);
				result.failed++;
				continue;
			}

			try {
				// 尝试发送
				await sendFunction(item);
				
				// 发送成功，从队列移除
				await this.dequeue(item.id);
				result.success++;
				console.log(`队列项 ${item.id} 发送成功`);
			} catch (error) {
				// 发送失败，增加重试计数
				const index = this.data.sendQueue.findIndex(q => q.id === item.id);
				if (index !== -1) {
					this.data.sendQueue[index].retryCount++;
					// @ts-ignore
					await this.plugin.saveData(this.data);
					console.log(`队列项 ${item.id} 发送失败，重试次数: ${this.data.sendQueue[index].retryCount}`);
				}
				result.failed++;
			}
		}

		return result;
	}

	/**
	 * 清理过期项
	 */
	async cleanExpired(): Promise<void> {
		const maxAge = QUEUE_CONFIG.MAX_AGE_HOURS * 60 * 60 * 1000;
		const now = Date.now();
		
		const originalLength = this.data.sendQueue.length;
		this.data.sendQueue = this.data.sendQueue.filter(item => {
			return (now - item.enqueuedAt) < maxAge;
		});
		
		if (this.data.sendQueue.length < originalLength) {
			// @ts-ignore
			await this.plugin.saveData(this.data);
			console.log(`清理了 ${originalLength - this.data.sendQueue.length} 个过期队列项`);
		}
	}
}
