/**
 * 啾啾邮局 (Chirp Chirp Post Office)
 * 主插件类
 */

import { Plugin } from 'obsidian';
import { PluginData, PluginSettings } from './types';
import { AuthModule } from './modules/AuthModule';
import { CryptoModule } from './modules/CryptoModule';
import { MailModule } from './modules/MailModule';
import { StorageModule } from './modules/StorageModule';
import { QueueModule } from './modules/QueueModule';
import { PollingModule } from './modules/PollingModule';
import { UIModule } from './modules/UIModule';
import { ReceiveLogger } from './modules/ReceiveLogger';
import { ChirpChirpSettingTab } from './ui/SettingTab';
import { ChirpService } from './services/ChirpService';
import { CHIRP_VIEW_TYPE, PostOfficeView } from './views/PostOfficeView';

// 默认设置
const DEFAULT_SETTINGS: PluginSettings = {
	pollingInterval: 5, // 5分钟
	deleteAfterProcess: false, // 不删除已处理邮件
	inboxFolder: '啾啾邮局', // 默认收件箱文件夹
	showWelcome: true, // 显示欢迎页面
};

// 默认数据
const DEFAULT_DATA: PluginData = {
	auth: {
		provider: null,
		email: '',
	},
	crypto: {
		publicKey: '',
		privateKey: '',
	},
	friends: [],
	sendHistory: [],
	sendQueue: [],
	processedMessageIds: [],
	failedMessageIds: [],
	settings: DEFAULT_SETTINGS,
};

export default class ChirpChirpPlugin extends Plugin {
	settings: PluginSettings;
	data: PluginData;
	
	// 模块实例
	authModule: AuthModule;
	cryptoModule: CryptoModule;
	mailModule: MailModule;
	storageModule: StorageModule;
	queueModule: QueueModule;
	pollingModule: PollingModule;
	uiModule: UIModule;
	receiveLogger: ReceiveLogger;
	
	// 服务实例
	chirpService: ChirpService;

	async onload() {
		console.log('加载啾啾邮局插件');

		// 加载数据
		await this.loadSettings();

		// 初始化模块
		this.initializeModules();

		// 注册自定义工作台视图
		this.registerView(CHIRP_VIEW_TYPE, (leaf) => new PostOfficeView(leaf, this));

		// 检查是否需要迁移
		await this.checkMigrationNeeded();

		// 注册左侧工具栏入口与底部状态栏入口
		this.addRibbonIcon('send', '啾啾邮局', () => {
			void this.uiModule.openPostOfficeView();
		});
		this.uiModule.registerStatusBarEntry();

		// 注册命令
		this.uiModule.registerCommands();

		// 注册右键菜单
		this.uiModule.registerContextMenus();

		// 添加设置标签页
		this.addSettingTab(new ChirpChirpSettingTab(this.app, this));

		// 显示欢迎页面（首次使用）
		if (this.settings.showWelcome && !this.data.auth.provider) {
			// 延迟显示，确保 Obsidian 完全加载
			setTimeout(() => {
				this.uiModule.showWelcome();
			}, 1000);
		}

		// 启动轮询（如果已配置）
		if (this.data.auth.provider) {
			this.pollingModule.start();
		}

		console.log('啾啾邮局插件加载完成');
	}

	async onunload() {
		console.log('卸载啾啾邮局插件');
		
		// 模块可能因加载失败而未初始化，卸载时做防御判断
		if (this.pollingModule) {
			// 停止轮询
			this.pollingModule.stop();
		}

		if (this.mailModule) {
			// 断开邮件连接
			await this.mailModule.disconnect();
		}

		if (this.storageModule) {
			// 立即落盘防抖中的保存，避免关闭窗口时丢失最后一条数据
			try {
				await this.storageModule.flush();
			} catch (error) {
				console.error('卸载时保存数据失败:', error);
			}
		}

		// 关闭插件时移除已打开的工作台视图
		this.app.workspace.detachLeavesOfType(CHIRP_VIEW_TYPE);
	}

	/**
	 * 初始化所有模块
	 */
	private initializeModules() {
		this.storageModule = new StorageModule(this, this.data);
		this.authModule = new AuthModule(this);
		this.cryptoModule = new CryptoModule();
		this.mailModule = new MailModule();
		this.queueModule = new QueueModule(this, this.data);
		this.receiveLogger = new ReceiveLogger(this);
		
		// 初始化服务
		this.chirpService = new ChirpService(this);
		
		// 初始化轮询模块（需要在 chirpService 之后）
		this.pollingModule = new PollingModule(this, this.data.settings.pollingInterval);
		
		// 初始化 UI 模块（需要在其他模块之后）
		this.uiModule = new UIModule(this);
	}

	/**
	 * 加载插件设置和数据
	 * 对 settings/auth/crypto/数组字段逐项兜底，避免旧版本 data.json 缺字段时出现 undefined
	 */
	async loadSettings() {
		const loadedData: Partial<PluginData> | null = await this.loadData();

		// 轮询间隔需要额外校验，非法值会令 setInterval 行为异常
		const rawInterval = loadedData?.settings?.pollingInterval;
		const pollingInterval = typeof rawInterval === 'number' && Number.isFinite(rawInterval) && rawInterval >= 1
			? rawInterval
			: DEFAULT_SETTINGS.pollingInterval;

		this.data = {
			auth: {
				provider: loadedData?.auth?.provider ?? DEFAULT_DATA.auth.provider,
				email: loadedData?.auth?.email ?? DEFAULT_DATA.auth.email,
				password: loadedData?.auth?.password,
			},
			crypto: {
				publicKey: loadedData?.crypto?.publicKey ?? DEFAULT_DATA.crypto.publicKey,
				privateKey: loadedData?.crypto?.privateKey ?? DEFAULT_DATA.crypto.privateKey,
			},
			friends: Array.isArray(loadedData?.friends) ? loadedData.friends : [],
			sendHistory: Array.isArray(loadedData?.sendHistory) ? loadedData.sendHistory : [],
			sendQueue: Array.isArray(loadedData?.sendQueue) ? loadedData.sendQueue : [],
			processedMessageIds: Array.isArray(loadedData?.processedMessageIds) ? loadedData.processedMessageIds : [],
			failedMessageIds: Array.isArray(loadedData?.failedMessageIds) ? loadedData.failedMessageIds : [],
			settings: {
				pollingInterval,
				deleteAfterProcess: loadedData?.settings?.deleteAfterProcess ?? DEFAULT_SETTINGS.deleteAfterProcess,
				inboxFolder: loadedData?.settings?.inboxFolder || DEFAULT_SETTINGS.inboxFolder,
				showWelcome: loadedData?.settings?.showWelcome ?? DEFAULT_SETTINGS.showWelcome,
			},
		};
		
		// 清理不再支持的 OAuth tokens 字段
		if ('oauthTokens' in this.data.auth) {
			delete (this.data.auth as any).oauthTokens;
		}
		
		this.settings = this.data.settings;
	}

	/**
	 * 检查是否需要从 Gmail/Hotmail 迁移
	 */
	private async checkMigrationNeeded() {
		const provider = this.data.auth.provider as string;
		
		if (provider === 'gmail' || provider === 'outlook') {
			// 显示迁移通知
			this.uiModule.showMigrationNotice(provider);
		}
	}

	/**
	 * 保存插件设置和数据
	 */
	async saveSettings() {
		this.data.settings = this.settings;
		await this.saveData(this.data);
	}
}
