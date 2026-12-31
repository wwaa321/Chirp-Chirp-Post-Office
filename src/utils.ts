/**
 * 工具函数
 */

/**
 * 验证邮箱地址格式
 */
export function validateEmail(email: string): boolean {
	const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
	return emailRegex.test(email);
}

/**
 * 净化路径/文件名片段
 * 去除跨平台非法字符与路径穿越写法，避免拼接路径时创建异常目录或写到目标文件夹之外
 */
export function sanitizePathSegment(input: string, fallback: string = '未命名'): string {
	const cleaned = (input || '')
		.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_') // 非法字符统一替换为下划线
		.replace(/\.{2,}/g, '.') // 防止 .. 构成上级目录穿越
		.replace(/^\.+|\.+$/g, '') // 去掉首尾的点
		.trim();

	return cleaned || fallback;
}

/**
 * 生成唯一ID
 */
export function generateId(): string {
	return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

/**
 * 混淆字符串（简单的Base64编码）
 */
export function obfuscate(text: string): string {
	return Buffer.from(text).toString('base64');
}

/**
 * 反混淆字符串
 */
export function deobfuscate(text: string): string {
	return Buffer.from(text, 'base64').toString('utf-8');
}

/**
 * 防抖函数
 */
export function debounce<T extends (...args: any[]) => any>(
	func: T,
	wait: number
): (...args: Parameters<T>) => void {
	let timeout: NodeJS.Timeout | null = null;
	
	return function(...args: Parameters<T>) {
		if (timeout) {
			clearTimeout(timeout);
		}
		
		timeout = setTimeout(() => {
			func(...args);
		}, wait);
	};
}

/**
 * 格式化时间戳
 */
export function formatTimestamp(timestamp: number): string {
	const date = new Date(timestamp);
	return date.toLocaleString('zh-CN', {
		year: 'numeric',
		month: '2-digit',
		day: '2-digit',
		hour: '2-digit',
		minute: '2-digit'
	});
}

/**
 * 检查是否超过时间限制
 */
export function isExpired(timestamp: number, maxAgeMs: number): boolean {
	return Date.now() - timestamp > maxAgeMs;
}

/**
 * 延迟函数
 */
export function delay(ms: number): Promise<void> {
	return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * 安全的JSON解析
 */
export function safeJsonParse<T>(json: string, defaultValue: T): T {
	try {
		return JSON.parse(json);
	} catch (error) {
		console.error('JSON解析失败:', error);
		return defaultValue;
	}
}

/**
 * 安全的JSON字符串化
 */
export function safeJsonStringify(obj: any, defaultValue: string = '{}'): string {
	try {
		return JSON.stringify(obj, null, 2);
	} catch (error) {
		console.error('JSON字符串化失败:', error);
		return defaultValue;
	}
}
