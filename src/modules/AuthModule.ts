/**
 * 认证模块
 * 负责处理应用专用密码认证
 */

import { Plugin } from 'obsidian';
import { EmailProvider } from '../types';

export interface IAuthModule {
	// 应用专用密码验证
	validateCredentials(email: string, password: string, provider: EmailProvider): Promise<boolean>;
}

export class AuthModule implements IAuthModule {
	private plugin: Plugin;

	constructor(plugin: Plugin) {
		this.plugin = plugin;
	}

	/**
	 * 验证应用专用密码凭证
	 * 注意：实际的连接测试在 MailModule 中进行
	 * 这个方法主要用于接口定义和未来扩展
	 */
	async validateCredentials(email: string, password: string, provider: EmailProvider): Promise<boolean> {
		console.log(`验证 ${provider} 凭证:`, email);
		
		// 实际的验证逻辑应该在 SettingTab 中调用 MailModule 的测试连接方法
		// 这里只是接口定义
		return true;
	}
}
