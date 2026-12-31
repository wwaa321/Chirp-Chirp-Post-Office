/**
 * 轮询模块
 * 负责定时检查新邮件
 */

import { Notice } from 'obsidian';
import ChirpChirpPlugin from '../main';
import { ErrorType } from '../types';

export interface IPollingModule {
	start(): void;
	stop(): void;
	setInterval(minutes: number): void;
	pollNow(): Promise<void>;
}

export class PollingModule implements IPollingModule {
	private plugin: ChirpChirpPlugin;
	private intervalId: number | null = null;
	private intervalMinutes: number;
	private isPolling: boolean = false;
	private failureCount: number = 0;
	private originalInterval: number;
	private readonly MAX_FAILURES = 3;
	private readonly EXTENDED_INTERVAL = 10; // 10分钟

	constructor(plugin: ChirpChirpPlugin, intervalMinutes: number = 5) {
		this.plugin = plugin;

		// 防御异常数据（undefined/NaN/负值），回落到默认的 5 分钟
		const safeInterval = typeof intervalMinutes === 'number' && Number.isFinite(intervalMinutes) && intervalMinutes >= 1
			? intervalMinutes
			: 5;
		this.intervalMinutes = safeInterval;
		this.originalInterval = safeInterval;
	}

	/**
	 * 启动轮询
	 */
	start(): void {
		if (this.intervalId !== null) {
			console.log('轮询已在运行中');
			return;
		}

		console.log(`启动轮询，间隔: ${this.intervalMinutes} 分钟`);

		// 立即执行一次轮询
		this.pollNow();

		// 设置定时轮询
		this.restartTimer();
	}

	/**
	 * 按当前 intervalMinutes 重建定时器（不立即触发轮询）
	 */
	private restartTimer(): void {
		if (this.intervalId !== null) {
			window.clearInterval(this.intervalId);
			this.intervalId = null;
		}

		const intervalMs = this.intervalMinutes * 60 * 1000;
		this.intervalId = window.setInterval(() => {
			this.pollNow();
		}, intervalMs);
	}

	/**
	 * 停止轮询
	 */
	stop(): void {
		if (this.intervalId !== null) {
			window.clearInterval(this.intervalId);
			this.intervalId = null;
			console.log('轮询已停止');
		}
	}

	/**
	 * 设置轮询间隔（用户配置入口）
	 * 会重置失败计数并回到正常间隔，避免退避状态覆盖用户的新设置
	 */
	setInterval(minutes: number): void {
		if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes < 1) {
			console.warn('轮询间隔不合法，使用默认值5分钟');
			minutes = 5;
		}

		if (minutes > 60) {
			minutes = 60;
		}

		this.intervalMinutes = minutes;
		this.originalInterval = minutes;
		this.failureCount = 0;

		// 如果正在运行，仅重建定时器，不额外触发一次立即轮询
		if (this.intervalId !== null) {
			this.restartTimer();
		}
	}

	/**
	 * 立即执行一次轮询
	 */
	async pollNow(): Promise<void> {
		// 防止并发轮询
		if (this.isPolling) {
			console.log('轮询正在进行中，跳过本次');
			return;
		}

		// 检查邮箱配置是否完整（缺授权码时轮询必然认证失败，直接跳过）
		if (!this.plugin.data.auth.email || !this.plugin.data.auth.provider || !this.plugin.data.auth.password) {
			console.log('邮箱未配置完整，跳过轮询');
			return;
		}

		this.isPolling = true;

		try {
			console.log('开始轮询新啾啾...');
			await this.plugin.chirpService.receiveChirps();

			// 轮询成功后顺带处理发送队列：清理过期项并重试离线啾啾（失败不影响轮询本身）
			try {
				await this.plugin.queueModule.cleanExpired();
				await this.plugin.chirpService.processQueue();
			} catch (queueError) {
				console.error('处理发送队列失败:', queueError);
			}

			// 同步工作台视图与状态栏（收到新信、队列变化后及时刷新）
			this.plugin.uiModule?.refreshPostOfficeView();

			// 轮询成功，重置失败计数并恢复原始间隔
			if (this.failureCount > 0) {
				console.log('轮询恢复正常，重置失败计数');
				this.failureCount = 0;

				if (this.intervalMinutes !== this.originalInterval) {
					console.log(`恢复原始轮询间隔: ${this.originalInterval} 分钟`);
					this.intervalMinutes = this.originalInterval;
					if (this.intervalId !== null) {
						this.restartTimer();
					}
				}
			}
		} catch (error: any) {
			console.error('轮询失败:', error);

			// 增加失败计数
			this.failureCount++;

			// 仅首次失败提示用户，避免每次轮询重复刷屏
			if (this.failureCount === 1) {
				this.notifyFailure(error);
			}

			// 连续失败3次后延长间隔
			if (this.failureCount >= this.MAX_FAILURES && this.intervalMinutes !== this.EXTENDED_INTERVAL) {
				console.warn(`连续失败 ${this.failureCount} 次，延长轮询间隔到 ${this.EXTENDED_INTERVAL} 分钟`);
				this.intervalMinutes = this.EXTENDED_INTERVAL;
				if (this.intervalId !== null) {
					this.restartTimer();
				}
			}
		} finally {
			this.isPolling = false;
		}
	}

	/**
	 * 根据错误类型给出用户提示
	 */
	private notifyFailure(error: any): void {
		if (error?.type === ErrorType.INVALID_KEY) {
			new Notice('尚未生成密钥对，无法解密收到的啾啾，请先在设置中配置邮箱生成密钥');
		} else if (error?.type === ErrorType.AUTH_FAILED) {
			new Notice('邮箱认证失败，请检查配置');
		} else if (error?.type === ErrorType.NETWORK_ERROR) {
			new Notice('网络连接失败，稍后重试');
		} else {
			new Notice('接收失败: ' + (error?.message || '未知错误'));
		}
	}

	/**
	 * 获取当前轮询状态
	 */
	isRunning(): boolean {
		return this.intervalId !== null;
	}

	/**
	 * 获取当前轮询间隔（分钟）
	 */
	getInterval(): number {
		return this.intervalMinutes;
	}
}
