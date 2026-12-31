/**
 * 加密模块
 * 负责 PGP 密钥管理和消息加密解密
 */

import * as openpgp from 'openpgp';
import { KeyPair, ChirpError, ErrorType } from '../types';
import { obfuscate, deobfuscate } from '../utils';

export interface ICryptoModule {
	generateKeyPair(name: string, email: string): Promise<KeyPair>;
	encryptMessage(message: string, publicKeyArmored: string): Promise<string>;
	decryptMessage(encryptedMessage: string, privateKeyArmored: string): Promise<string>;
	validatePublicKey(publicKeyArmored: string): Promise<boolean>;
	obfuscatePrivateKey(privateKey: string): string;
	deobfuscatePrivateKey(obfuscatedKey: string): string;
}

export class CryptoModule implements ICryptoModule {
	private currentPublicKey: string = '';
	private currentPrivateKey: openpgp.PrivateKey | null = null;

	/**
	 * 生成 PGP 密钥对（2048位）
	 */
	async generateKeyPair(name: string, email: string): Promise<KeyPair> {
		try {
			const { privateKey, publicKey } = await openpgp.generateKey({
				type: 'rsa',
				rsaBits: 2048,
				userIDs: [{ name, email }],
				format: 'armored'
			});

			this.currentPublicKey = publicKey;
			this.currentPrivateKey = await openpgp.readPrivateKey({ armoredKey: privateKey });

			return {
				publicKey,
				privateKey
			};
		} catch (error) {
			console.error('生成密钥对失败:', error);
			throw new ChirpError(
				ErrorType.ENCRYPTION_FAILED,
				'生成密钥对失败',
				error
			);
		}
	}

	/**
	 * 使用公钥加密消息
	 */
	async encryptMessage(message: string, publicKeyArmored: string): Promise<string> {
		try {
			// 读取公钥
			const publicKey = await openpgp.readKey({ armoredKey: publicKeyArmored });

			// 加密消息
			const encrypted = await openpgp.encrypt({
				message: await openpgp.createMessage({ text: message }),
				encryptionKeys: publicKey
			});

			return encrypted as string;
		} catch (error) {
			console.error('加密消息失败:', error);
			throw new ChirpError(
				ErrorType.ENCRYPTION_FAILED,
				'加密消息失败',
				error
			);
		}
	}

	/**
	 * 使用私钥解密消息
	 */
	async decryptMessage(encryptedMessage: string, privateKeyArmored: string): Promise<string> {
		try {
			// 读取私钥
			const privateKey = await openpgp.readPrivateKey({ armoredKey: privateKeyArmored });

			// 读取加密消息
			const message = await openpgp.readMessage({
				armoredMessage: encryptedMessage
			});

			// 解密
			const { data: decrypted } = await openpgp.decrypt({
				message,
				decryptionKeys: privateKey
			});

			return decrypted as string;
		} catch (error) {
			console.error('解密消息失败:', error);
			throw new ChirpError(
				ErrorType.DECRYPTION_FAILED,
				'解密消息失败',
				error
			);
		}
	}

	/**
	 * 验证公钥格式
	 */
	async validatePublicKey(publicKeyArmored: string): Promise<boolean> {
		try {
			const publicKey = await openpgp.readKey({ armoredKey: publicKeyArmored });
			return publicKey !== null && publicKey !== undefined;
		} catch (error) {
			console.error('公钥验证失败:', error);
			return false;
		}
	}

	/**
	 * 混淆私钥（简单的Base64编码）
	 */
	obfuscatePrivateKey(privateKey: string): string {
		return obfuscate(privateKey);
	}

	/**
	 * 反混淆私钥
	 */
	deobfuscatePrivateKey(obfuscatedKey: string): string {
		return deobfuscate(obfuscatedKey);
	}

	/**
	 * 导入私钥
	 */
	async importPrivateKey(privateKeyArmored: string): Promise<void> {
		try {
			this.currentPrivateKey = await openpgp.readPrivateKey({ armoredKey: privateKeyArmored });
		} catch (error) {
			console.error('导入私钥失败:', error);
			throw new ChirpError(
				ErrorType.INVALID_KEY,
				'导入私钥失败',
				error
			);
		}
	}

	/**
	 * 导入公钥
	 */
	async importPublicKey(publicKeyArmored: string): Promise<void> {
		try {
			const publicKey = await openpgp.readKey({ armoredKey: publicKeyArmored });
			if (publicKey) {
				this.currentPublicKey = publicKeyArmored;
			}
		} catch (error) {
			console.error('导入公钥失败:', error);
			throw new ChirpError(
				ErrorType.INVALID_KEY,
				'导入公钥失败',
				error
			);
		}
	}

	/**
	 * 获取当前公钥
	 */
	getCurrentPublicKey(): string {
		return this.currentPublicKey;
	}

	/**
	 * 获取当前私钥
	 */
	getCurrentPrivateKey(): openpgp.PrivateKey | null {
		return this.currentPrivateKey;
	}
}
