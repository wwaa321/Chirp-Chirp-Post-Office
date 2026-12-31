/**
 * 设置标签页
 * 手绘信纸风格：邮箱配置、轮询配置、邮件处理
 */

import { App, PluginSettingTab, Setting, Notice, Modal } from 'obsidian';
import ChirpChirpPlugin from '../main';
import { EMAIL_PROVIDERS, getSupportedProviders } from '../constants';
import { EmailProvider } from '../types';
import { ChirpIconName, appendChirpIcon, createChirpButton } from './icons';

export class ChirpChirpSettingTab extends PluginSettingTab {
	plugin: ChirpChirpPlugin;

	constructor(app: App, plugin: ChirpChirpPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();
		containerEl.addClass('chirp-settings');

		// 标题
		containerEl.createEl('h1', { text: '啾啾邮局设置', cls: 'chirp-settings-title' });
		containerEl.createEl('p', {
			text: '把邮筒、钥匙和慢递的节奏安顿好。',
			cls: 'chirp-settings-sub'
		});

		// 邮箱配置部分
		this.renderEmailSection(containerEl);

		// 轮询配置部分
		this.renderPollingSection(containerEl);

		// 邮件处理配置部分
		this.renderMailHandlingSection(containerEl);
	}

	/**
	 * 创建设置分组卡片（手绘纸张 + 标签）
	 */
	private createSectionCard(containerEl: HTMLElement, icon: ChirpIconName, label: string): HTMLElement {
		const card = containerEl.createDiv({ cls: 'chirp-paper-card chirp-settings-card' });
		const header = card.createDiv({ cls: 'chirp-settings-card-label' });
		appendChirpIcon(header, icon);
		header.appendText(label);
		return card;
	}

	/**
	 * 渲染邮箱配置部分
	 */
	private renderEmailSection(containerEl: HTMLElement): void {
		const card = this.createSectionCard(containerEl, 'mail', '邮箱配置');

		// 邮箱服务商选择
		new Setting(card)
			.setName('邮箱服务商')
			.setDesc('选择你要用来寄信和收信的邮箱')
			.addDropdown(dropdown => {
				dropdown.selectEl.addClass('chirp-select');
				// 添加空选项
				dropdown.addOption('', '请选择...');

				// 添加所有支持的服务商
				const providers = getSupportedProviders();
				providers.forEach(provider => {
					dropdown.addOption(provider.id, provider.name);
				});

				// 设置当前值
				dropdown.setValue(this.plugin.data.auth.provider || '');

				// 监听变化
				dropdown.onChange(async (value) => {
					if (value) {
						this.plugin.data.auth.provider = value as EmailProvider;
						await this.plugin.saveSettings();
						this.plugin.uiModule?.updateStatusBarEntry();

						// 重新渲染以显示对应的认证界面
						this.display();
					}
				});
			});

		// 如果已选择服务商，显示对应的认证界面
		if (this.plugin.data.auth.provider) {
			this.renderAuthSection(card, this.plugin.data.auth.provider);
		}
	}

	/**
	 * 渲染认证部分
	 */
	private renderAuthSection(containerEl: HTMLElement, provider: EmailProvider): void {
		if (!EMAIL_PROVIDERS[provider]) return;

		containerEl.createEl('h4', { text: '认证配置', cls: 'chirp-settings-subheading' });

		// 所有支持的服务商都使用应用专用密码认证
		this.renderPasswordSection(containerEl, provider);
	}

	/**
	 * 渲染应用专用密码认证部分
	 */
	private renderPasswordSection(containerEl: HTMLElement, provider: EmailProvider): void {
		// 引导教程
		const tutorialDiv = containerEl.createDiv({ cls: 'chirp-tutorial' });
		tutorialDiv.createEl('p', {
			text: '如何获取授权码',
			cls: 'chirp-tutorial-title'
		});

		const steps = this.getProviderTutorialSteps(provider);
		const ol = tutorialDiv.createEl('ol');
		steps.forEach(step => {
			ol.createEl('li', { text: step });
		});

		// 邮箱地址输入
		new Setting(containerEl)
			.setName('邮箱地址')
			.setDesc('输入您的邮箱地址')
			.addText(text => {
				let placeholder = 'example@example.com';
				if (provider === '163') placeholder = 'example@163.com';
				else if (provider === '126') placeholder = 'example@126.com';
				else if (provider === 'qq') placeholder = 'example@qq.com';

				text.inputEl.addClass('chirp-input');
				text
					.setPlaceholder(placeholder)
					.setValue(this.plugin.data.auth.email || '')
					.onChange(async (value) => {
						this.plugin.data.auth.email = value;
						await this.plugin.saveSettings();
						this.plugin.uiModule?.updateStatusBarEntry();
					});
			});

		// 授权码输入
		new Setting(containerEl)
			.setName('授权码')
			.setDesc('粘贴从邮箱设置中获取的授权码')
			.addText(text => {
				text.inputEl.addClass('chirp-input');
				text
					.setPlaceholder('输入授权码')
					.setValue(this.plugin.data.auth.password || '')
					.onChange(async (value) => {
						this.plugin.data.auth.password = value;
						await this.plugin.saveSettings();
						this.plugin.uiModule?.updateStatusBarEntry();
					});
				text.inputEl.type = 'password';
			});

		// 测试连接按钮
		new Setting(containerEl)
			.setName('测试连接')
			.setDesc('按服务商实际协议验证收发是否可用')
			.addButton(button => {
				button
					.setButtonText('测试连接')
					.setCta()
					.onClick(async () => {
						if (!this.plugin.data.auth.email || !this.plugin.data.auth.password) {
							new Notice('请先填写邮箱地址和授权码');
							return;
						}

						// 显示测试中提示
						const notice = new Notice('正在测试连接...', 0);
						button.setDisabled(true);

						try {
							// 测试收信连接（按服务商实际协议：163/126 测 POP3，QQ 测 IMAP）
							await this.plugin.mailModule.testReceiveConnection(
								this.plugin.data.auth.email,
								this.plugin.data.auth.password,
								provider
							);

							// 测试 SMTP 连接
							await this.plugin.mailModule.testSMTPConnection(
								this.plugin.data.auth.email,
								this.plugin.data.auth.password,
								provider
							);

							notice.hide();
							new Notice('连接成功！邮箱配置正确');

							// 保存配置
							await this.plugin.saveSettings();
							this.plugin.uiModule?.updateStatusBarEntry();

							// 如果还没有密钥对，自动生成
							if (!this.plugin.data.crypto.publicKey) {
								await this.generateKeyPair();
							}
						} catch (error: any) {
							notice.hide();
							console.error('测试连接失败:', error);

							// 显示详细错误信息
							if (error.type === 'AUTH_FAILED') {
								new Notice('邮箱地址或授权码错误，请检查后重试');
							} else if (error.type === 'NETWORK_ERROR') {
								new Notice('网络连接失败，请检查网络设置');
							} else {
								new Notice('连接失败: ' + (error.message || '未知错误'));
							}
						} finally {
							button.setDisabled(false);
						}
					});
			});
	}

	/**
	 * 获取服务商教程步骤
	 */
	private getProviderTutorialSteps(provider: EmailProvider): string[] {
		if (provider === '163') {
			return [
				'访问 mail.163.com 并登录',
				'点击顶部"设置" → "POP3/SMTP/IMAP"',
				'开启"POP3/SMTP服务及IMAP/SMTP服务"',
				'点击"客户端授权密码"，按提示生成授权码',
				'复制授权码并粘贴到下方输入框'
			];
		} else if (provider === '126') {
			return [
				'访问 mail.126.com 并登录',
				'点击顶部"设置" → "POP3/SMTP/IMAP"',
				'开启"POP3/SMTP服务及IMAP/SMTP服务"',
				'点击"客户端授权密码"，按提示生成授权码',
				'复制授权码并粘贴到下方输入框'
			];
		} else if (provider === 'qq') {
			return [
				'访问 mail.qq.com 并登录',
				'点击顶部"设置" → "账户"',
				'找到"POP3/IMAP/SMTP/Exchange/CardDAV/CalDAV服务"',
				'开启"IMAP/SMTP服务"',
				'点击"生成授权码"，按提示完成验证',
				'复制授权码并粘贴到下方输入框'
			];
		}
		return [];
	}

	/**
	 * 渲染轮询配置部分
	 */
	private renderPollingSection(containerEl: HTMLElement): void {
		const card = this.createSectionCard(containerEl, 'clock', '轮询配置');

		// 当前间隔文本，拖动滑块时实时更新
		let currentValueEl: HTMLElement;

		new Setting(card)
			.setName('检查间隔')
			.setDesc('自动检查新邮件的时间间隔（分钟）')
			.addSlider(slider => {
				slider
					.setLimits(1, 60, 1)
					.setValue(this.plugin.settings.pollingInterval)
					.setDynamicTooltip()
					.onChange(async (value) => {
						this.plugin.settings.pollingInterval = value;
						// 实时更新下方的当前间隔文案
						currentValueEl?.setText(`当前间隔：${value} 分钟`);
						await this.plugin.saveSettings();

						// 更新轮询间隔
						if (this.plugin.pollingModule) {
							this.plugin.pollingModule.setInterval(value);
						}
					});
			})
			.addExtraButton(button => {
				button
					.setIcon('reset')
					.setTooltip('重置为默认值（5分钟）')
					.onClick(async () => {
						this.plugin.settings.pollingInterval = 5;
						await this.plugin.saveSettings();
						// 同步重置实际运行的轮询定时器
						if (this.plugin.pollingModule) {
							this.plugin.pollingModule.setInterval(5);
						}
						this.display();
					});
			});

		// 显示当前值
		currentValueEl = card.createEl('p', {
			text: `当前间隔：${this.plugin.settings.pollingInterval} 分钟`,
			cls: 'chirp-hint-text'
		});
	}

	/**
	 * 渲染邮件处理配置部分
	 */
	private renderMailHandlingSection(containerEl: HTMLElement): void {
		const card = this.createSectionCard(containerEl, 'folder', '邮件处理');

		new Setting(card)
			.setName('收件箱文件夹')
			.setDesc('接收到的啾啾按发件人分文件夹存放')
			.addText(text => {
				text.inputEl.addClass('chirp-input');
				text
					.setPlaceholder('啾啾邮局')
					.setValue(this.plugin.settings.inboxFolder)
					.onChange(async (value) => {
						this.plugin.settings.inboxFolder = value || '啾啾邮局';
						await this.plugin.saveSettings();
					});
			});
	}

	/**
	 * 生成密钥对
	 */
	private async generateKeyPair(): Promise<void> {
		// 常驻提示需要在成功和失败路径都关闭，否则失败后会一直挂在界面上
		const notice = new Notice('正在生成密钥对...', 0);
		try {
			// 从邮箱地址提取用户名
			const email = this.plugin.data.auth.email;
			const name = email.split('@')[0];

			// 生成密钥对
			const keyPair = await this.plugin.cryptoModule.generateKeyPair(name, email);

			// 保存密钥对
			this.plugin.data.crypto.publicKey = keyPair.publicKey;
			this.plugin.data.crypto.privateKey = keyPair.privateKey;
			await this.plugin.saveSettings();

			notice.hide();

			// 显示公钥
			this.showPublicKey(keyPair.publicKey);
		} catch (error: any) {
			notice.hide();
			new Notice('密钥生成失败: ' + error.message);
		}
	}

	/**
	 * 显示公钥
	 */
	private showPublicKey(publicKey: string): void {
		// 创建一个自定义模态框显示公钥
		const modal = new (class extends Modal {
			constructor(app: App) {
				super(app);
			}

			onOpen() {
				this.modalEl.addClass('chirp-modal-shell');
				this.titleEl.empty();
				const titleIcon = this.titleEl.createSpan({ cls: 'chirp-modal-title-icon' });
				appendChirpIcon(titleIcon, 'key');
				this.titleEl.appendText('你的公钥');
				this.display(publicKey);
			}

			display(key: string) {
				const { contentEl } = this;
				contentEl.empty();
				contentEl.addClass('chirp-modal-content');

				contentEl.createDiv({
					cls: 'chirp-modal-hint',
					text: '密钥对已生成！请将下面的公钥分享给你的好友，他们需要这个公钥才能给你发送啾啾。'
				});

				// 公钥显示区域
				const keyDisplay = contentEl.createEl('div', {
					cls: 'chirp-key-box'
				});
				keyDisplay.setText(key);

				// 按钮容器
				const actions = contentEl.createDiv({ cls: 'chirp-modal-actions' });
				const copyBtn = createChirpButton(actions, {
					text: '复制公钥',
					icon: 'copy',
					cls: 'chirp-btn-primary'
				});
				copyBtn.onclick = async () => {
					// writeText 是异步的，必须 await 才能捕获写入失败
					try {
						await navigator.clipboard.writeText(key);
						new Notice('公钥已复制到剪贴板');
					} catch (error) {
						console.error('复制失败:', error);
						new Notice('复制失败，请手动复制');
					}
				};
			}
		})(this.app);

		modal.open();
	}
}
