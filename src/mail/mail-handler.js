/**
 * 邮件处理模块
 * 在插件进程内直接封装 IMAP / POP3 / SMTP 操作（不再经过本地 HTTP 代理）
 */

const nodemailer = require('nodemailer');
const imaps = require('imap-simple');
const POP3Handler = require('./pop3-handler');

// 连接超时配置（毫秒），避免网络异常时无限等待
const CONNECTION_TIMEOUT = 15000;
const SOCKET_TIMEOUT = 30000;

// 邮箱服务商配置
const EMAIL_CONFIGS = {
    '163': {
        // 163邮箱也使用POP3，避免IMAP限制
        usePOP3: true,
        pop3: {
            host: 'pop.163.com',
            port: 995
        },
        imap: {
            host: 'imap.163.com',
            port: 993,
            tls: true
        },
        smtp: {
            host: 'smtp.163.com',
            port: 465,
            secure: true
        }
    },
    '126': {
        // 126邮箱IMAP有限制，使用POP3代替
        usePOP3: true,
        pop3: {
            host: 'pop.126.com',
            port: 995
        },
        imap: {
            host: 'imap.126.com',
            port: 993,
            tls: true,
            tlsOptions: {
                rejectUnauthorized: false,
                servername: 'imap.126.com',
                minVersion: 'TLSv1'
            },
            authTimeout: 30000,
            connTimeout: 30000,
            keepalive: false
        },
        smtp: {
            host: 'smtp.126.com',
            port: 465,
            secure: true,
            tls: {
                rejectUnauthorized: false,
                minVersion: 'TLSv1'
            }
        }
    },
    'qq': {
        imap: {
            host: 'imap.qq.com',
            port: 993,
            tls: true
        },
        smtp: {
            host: 'smtp.qq.com',
            port: 465,
            secure: true
        }
    }
};

class MailHandler {
    /**
     * 该服务商是否使用 POP3 收信
     */
    static isPOP3Provider(provider) {
        const config = EMAIL_CONFIGS[provider];
        return !!(config && config.usePOP3 && config.pop3);
    }

    /**
     * 创建 IMAP 配置对象
     */
    static createIMAPConfig(email, password, config) {
        const imapConfig = {
            user: email,
            password: password,
            host: config.imap.host,
            port: config.imap.port,
            tls: config.imap.tls,
            authTimeout: config.imap.authTimeout || CONNECTION_TIMEOUT,
            connTimeout: config.imap.connTimeout || CONNECTION_TIMEOUT
        };

        // 如果配置中有 tlsOptions，添加到连接配置中
        if (config.imap.tlsOptions) {
            imapConfig.tlsOptions = config.imap.tlsOptions;
        }

        // 如果配置中有 keepalive，添加到连接配置中
        if (config.imap.keepalive !== undefined) {
            imapConfig.keepalive = config.imap.keepalive;
        }

        return imapConfig;
    }

    /**
     * 创建 SMTP 传输配置对象
     */
    static createSMTPConfig(email, password, config) {
        const smtpConfig = {
            host: config.smtp.host,
            port: config.smtp.port,
            secure: config.smtp.secure,
            connectionTimeout: CONNECTION_TIMEOUT,
            greetingTimeout: CONNECTION_TIMEOUT,
            socketTimeout: SOCKET_TIMEOUT,
            auth: {
                user: email,
                pass: password
            }
        };

        // 如果配置中有 tls 选项，添加到连接配置中
        if (config.smtp.tls) {
            smtpConfig.tls = config.smtp.tls;
        }

        return smtpConfig;
    }

    /**
     * 测试 IMAP 连接
     */
    static async testIMAP(email, password, provider) {
        const config = EMAIL_CONFIGS[provider];
        if (!config) {
            throw new Error(`不支持的邮箱服务商: ${provider}`);
        }

        console.log(`测试 IMAP 连接: ${email} @ ${provider}`);

        const imapConfig = this.createIMAPConfig(email, password, config);

        const connection = await imaps.connect({
            imap: imapConfig
        });

        connection.end();
        console.log('IMAP 连接测试成功');

        return {
            connected: true,
            provider: provider,
            host: config.imap.host
        };
    }

    /**
     * 测试 POP3 连接
     */
    static async testPOP3(email, password, provider) {
        const config = EMAIL_CONFIGS[provider];
        if (!config || !config.pop3) {
            throw new Error(`不支持的邮箱服务商: ${provider}`);
        }

        return await POP3Handler.testPOP3(
            email,
            password,
            config.pop3.host,
            config.pop3.port
        );
    }

    /**
     * 测试 SMTP 连接
     */
    static async testSMTP(email, password, provider) {
        const config = EMAIL_CONFIGS[provider];
        if (!config) {
            throw new Error(`不支持的邮箱服务商: ${provider}`);
        }

        console.log(`测试 SMTP 连接: ${email} @ ${provider}`);

        const transporter = nodemailer.createTransport(
            this.createSMTPConfig(email, password, config)
        );

        await transporter.verify();
        console.log('SMTP 连接测试成功');

        return {
            connected: true,
            provider: provider,
            host: config.smtp.host
        };
    }

    /**
     * 发送邮件
     */
    static async sendEmail(to, subject, body, credentials) {
        const { email, password, provider } = credentials;
        const config = EMAIL_CONFIGS[provider];

        if (!config) {
            throw new Error(`不支持的邮箱服务商: ${provider}`);
        }

        console.log(`发送邮件: ${email} -> ${to}`);

        const transporter = nodemailer.createTransport(
            this.createSMTPConfig(email, password, config)
        );

        const info = await transporter.sendMail({
            from: email,
            to: to,
            subject: subject,
            text: body
        });

        console.log(`邮件发送成功: ${info.messageId}`);
        return { messageId: info.messageId };
    }

    /**
     * 获取未读邮件
     */
    static async fetchEmails(credentials, friendEmails = []) {
        const { email, password, provider } = credentials;
        const config = EMAIL_CONFIGS[provider];

        if (!config) {
            throw new Error(`不支持的邮箱服务商: ${provider}`);
        }

        console.log(`获取未读邮件: ${email}`);

        // 如果配置指定使用POP3（如163/126邮箱）
        if (config.usePOP3 && config.pop3) {
            console.log('使用POP3协议获取邮件...');
            try {
                const emails = await POP3Handler.fetchEmailsPOP3(
                    email,
                    password,
                    config.pop3.host,
                    config.pop3.port,
                    friendEmails
                );
                return emails;
            } catch (error) {
                console.error('POP3获取邮件失败:', error.message);
                throw error;
            }
        }

        // 否则使用IMAP
        console.log('使用IMAP协议获取邮件...');

        const imapConfig = this.createIMAPConfig(email, password, config);

        let connection;
        try {
            connection = await imaps.connect({
                imap: imapConfig
            });

            // 只读模式打开邮箱，避免触发安全检查
            console.log('打开收件箱（只读模式）...');
            await connection.openBox('INBOX', true);

            // 搜索未读邮件，主题包含 [ChirpChirp]
            console.log('搜索未读邮件...');
            const searchCriteria = ['UNSEEN', ['SUBJECT', '[ChirpChirp]']];
            const fetchOptions = {
                bodies: ['HEADER.FIELDS (FROM TO SUBJECT DATE MESSAGE-ID)', 'TEXT'],
                markSeen: false,
                struct: true
            };

            const messages = await connection.search(searchCriteria, fetchOptions);
            console.log(`找到 ${messages.length} 封匹配的邮件`);

            const emails = [];
            for (const msg of messages) {
                try {
                    // 获取邮件头
                    const headerPart = msg.parts.find(p =>
                        p.which === 'HEADER.FIELDS (FROM TO SUBJECT DATE MESSAGE-ID)'
                    );

                    // 获取邮件正文
                    const bodyPart = msg.parts.find(p => p.which === 'TEXT');

                    if (headerPart && bodyPart) {
                        const from = this.extractHeader(headerPart.body, 'from');
                        const fromEmail = this.extractEmailAddress(from);

                        // 如果提供了好友邮箱列表，只处理来自好友的邮件
                        if (friendEmails.length > 0 && !friendEmails.includes(fromEmail)) {
                            console.log(`跳过非好友邮件: ${fromEmail}`);
                            continue;
                        }

                        emails.push({
                            messageId: this.extractHeader(headerPart.body, 'message-id'),
                            from: fromEmail,
                            subject: this.extractHeader(headerPart.body, 'subject'),
                            body: bodyPart.body.toString(),
                            date: new Date(this.extractHeader(headerPart.body, 'date'))
                        });
                    }
                } catch (error) {
                    console.error('解析邮件失败:', error.message);
                }
            }

            connection.end();
            console.log(`获取到 ${emails.length} 封未读啾啾`);

            return emails;
        } catch (error) {
            // 确保连接被关闭
            if (connection) {
                try {
                    connection.end();
                } catch (e) {
                    console.error('关闭连接时出错:', e.message);
                }
            }

            // 重新抛出错误
            console.error('获取邮件时出错:', error.message);
            throw error;
        }
    }

    /**
     * 批量标记邮件为已读（共用一条连接，减少握手开销）
     * POP3 服务商直接跳过
     */
    static async markAsReadBatch(messageIds, credentials) {
        if (!messageIds || messageIds.length === 0) {
            return { skipped: true, count: 0 };
        }

        const { email, password, provider } = credentials;
        const config = EMAIL_CONFIGS[provider];

        if (!config) {
            throw new Error(`不支持的邮箱服务商: ${provider}`);
        }

        // POP3 协议不支持标记已读，直接跳过
        if (config.usePOP3) {
            console.log(`${provider} 使用POP3协议，跳过标记已读`);
            return { skipped: true, count: 0 };
        }

        console.log(`批量标记邮件已读: ${messageIds.length} 封`);

        const imapConfig = this.createIMAPConfig(email, password, config);

        let connection;
        let markedCount = 0;
        try {
            connection = await imaps.connect({
                imap: imapConfig
            });

            await connection.openBox('INBOX');

            for (const messageId of messageIds) {
                // 单封邮件搜索/标记失败不影响其余邮件
                try {
                    const messages = await connection.search([['HEADER', 'MESSAGE-ID', messageId]], {
                        bodies: '',
                        markSeen: false
                    });

                    if (messages.length > 0) {
                        await connection.addFlags(messages[0].attributes.uid, '\\Seen');
                        markedCount++;
                    } else {
                        console.log(`未找到邮件: ${messageId}`);
                    }
                } catch (itemError) {
                    console.error(`标记邮件失败: ${messageId}`, itemError.message);
                }
            }
        } finally {
            // 无论成功失败都关闭连接，避免异常路径连接泄漏
            if (connection) {
                try {
                    connection.end();
                } catch (e) {
                    console.error('关闭连接时出错:', e.message);
                }
            }
        }

        return { skipped: false, count: markedCount };
    }

    /**
     * 标记单封邮件为已读（内部复用批量实现）
     */
    static async markAsRead(messageId, credentials) {
        return await this.markAsReadBatch([messageId], credentials);
    }

    /**
     * 辅助方法：提取邮件头信息
     */
    static extractHeader(headerBody, headerName) {
        const value = headerBody[headerName];
        if (Array.isArray(value)) {
            return value[0] || '';
        }
        return value || '';
    }

    /**
     * 辅助方法：从邮箱地址中提取纯邮箱
     */
    static extractEmailAddress(fromHeader) {
        // 处理格式如 "Name <email@example.com>" 或 "email@example.com"
        const match = fromHeader.match(/<(.+?)>/);
        if (match) {
            return match[1].trim();
        }
        return fromHeader.trim();
    }
}

module.exports = MailHandler;
