/**
 * 欢迎向导模态框
 */

import { App, Modal, Setting, setIcon } from 'obsidian';
import ChirpChirpPlugin from '../main';

export class WelcomeModal extends Modal {
	plugin: ChirpChirpPlugin;

	constructor(app: App, plugin: ChirpChirpPlugin) {
		super(app);
		this.plugin = plugin;
	}

	onOpen() {
		const { contentEl } = this;
		this.modalEl.addClass('chirp-modal-shell chirp-welcome-shell');
		contentEl.empty();
		contentEl.addClass('chirp-welcome-modal');

		// 标题
		const titleEl = contentEl.createEl('h1', { cls: 'chirp-welcome-title' });
		setIcon(titleEl.createSpan({ cls: 'chirp-title-icon' }), 'mail');
		titleEl.appendText('欢迎使用啾啾邮局！');

		// 介绍
		const intro = contentEl.createDiv({ cls: 'chirp-welcome-intro' });
		intro.createEl('p', { 
			text: '啾啾邮局是一个端到端加密的笔记分享插件，让你可以安全地与朋友分享 Obsidian 笔记。'
		});

		// 特性列表
		const features = contentEl.createDiv({ cls: 'chirp-welcome-features' });
		features.createEl('h3', { text: '主要特性' });
		
		const featureList = features.createEl('ul');
		featureList.createEl('li', { text: '端到端加密 - 只有你和好友能看到笔记内容' });
		featureList.createEl('li', { text: '邮件传输 - 使用你自己的邮箱发送和接收' });
		featureList.createEl('li', { text: '地址簿管理 - 轻松管理好友列表' });
		featureList.createEl('li', { text: '自动轮询 - 定时检查新啾啾' });
		featureList.createEl('li', { text: '发送历史 - 追踪所有发送记录' });

		// 快速开始步骤
		const steps = contentEl.createDiv({ cls: 'chirp-welcome-steps' });
		steps.createEl('h3', { text: '快速开始' });
		
		const stepList = steps.createEl('ol');
		stepList.createEl('li', { text: '配置邮箱 - 选择邮箱服务商并完成认证' });
		stepList.createEl('li', { text: '生成密钥对 - 系统会自动为你生成加密密钥' });
		stepList.createEl('li', { text: '添加好友 - 添加好友的邮箱和公钥' });
		stepList.createEl('li', { text: '开始啾啾 - 选择笔记发送给好友！' });

		// 按钮
		const buttonContainer = contentEl.createDiv({ cls: 'chirp-welcome-buttons' });
		
		// 开始配置按钮
		const startBtn = buttonContainer.createEl('button', {
			text: '开始配置',
			cls: 'chirp-btn chirp-btn-primary'
		});
		startBtn.onclick = () => {
			this.close();
			// 打开设置页面
			// @ts-ignore
			this.app.setting.open();
			// @ts-ignore
			this.app.setting.openTabById(this.plugin.manifest.id);
		};

		// 稍后配置按钮
		const laterBtn = buttonContainer.createEl('button', {
			text: '稍后配置',
			cls: 'chirp-btn chirp-btn-ghost'
		});
		laterBtn.onclick = () => {
			this.close();
		};

		// 不再显示复选框
		new Setting(contentEl)
			.setName('不再显示此欢迎页面')
			.addToggle(toggle => {
				toggle
					.setValue(!this.plugin.data.settings.showWelcome)
					.onChange(async (value) => {
						this.plugin.data.settings.showWelcome = !value;
						await this.plugin.saveSettings();
					});
			});
	}

	onClose() {
		const { contentEl } = this;
		contentEl.empty();
	}
}
