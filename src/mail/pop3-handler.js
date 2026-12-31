/**
 * POP3 邮件处理模块
 * 用于 163 / 126 等使用 POP3 收信的邮箱
 */

const POP3Client = require('poplib');
const { simpleParser } = require('mailparser');

class POP3Handler {
    /**
     * 测试POP3连接
     */
    static async testPOP3(email, password, host, port = 995) {
        return new Promise((resolve, reject) => {
            console.log(`测试 POP3 连接: ${email} @ ${host}:${port}`);

            const client = new POP3Client(port, host, {
                tlserrs: false,
                enabletls: true,
                debug: false
            });

            let authenticated = false;

            client.on('error', (err) => {
                if (!authenticated) {
                    reject(new Error(`POP3连接失败: ${err.message}`));
                }
            });

            client.on('connect', () => {
                console.log('POP3连接已建立，开始认证...');
                client.login(email, password);
            });

            client.on('login', (status, data) => {
                if (status) {
                    console.log('POP3认证成功');
                    authenticated = true;
                    client.quit();
                    resolve({
                        connected: true,
                        host: host,
                        port: port
                    });
                } else {
                    reject(new Error(`POP3认证失败: ${data}`));
                }
            });

            client.on('quit', () => {
                console.log('POP3连接已关闭');
            });
        });
    }

    /**
     * 使用POP3获取邮件
     */
    static async fetchEmailsPOP3(email, password, host, port = 995, friendEmails = []) {
        return new Promise((resolve, reject) => {
            console.log(`使用POP3获取邮件: ${email}`);

            const client = new POP3Client(port, host, {
                tlserrs: false,
                enabletls: true,
                debug: false
            });

            const emails = [];
            let messageCount = 0;
            let currentMessage = 0;
            let messageList = [];

            client.on('error', (err) => {
                reject(new Error(`POP3错误: ${err.message}`));
            });

            client.on('connect', () => {
                console.log('POP3连接已建立');
                client.login(email, password);
            });

            client.on('login', (status, data) => {
                if (status) {
                    console.log('POP3认证成功，获取邮件列表...');
                    client.list();
                } else {
                    reject(new Error(`POP3认证失败: ${data}`));
                }
            });

            client.on('list', (status, msgcount, msgnumber, data, rawdata) => {
                if (status === false) {
                    reject(new Error(`获取邮件列表失败: ${msgcount}`));
                    return;
                }

                messageCount = msgcount;
                console.log(`邮箱中共有 ${messageCount} 封邮件`);

                if (messageCount === 0) {
                    client.quit();
                    resolve([]);
                    return;
                }

                // 解析邮件列表
                const lines = rawdata.toString().split('\r\n');
                for (const line of lines) {
                    const match = line.match(/^(\d+)\s+(\d+)/);
                    if (match) {
                        messageList.push({
                            number: parseInt(match[1]),
                            size: parseInt(match[2])
                        });
                    }
                }

                // 从最新的邮件开始获取（倒序）
                if (messageList.length > 0) {
                    currentMessage = messageList.length;
                    retrieveNextMessage();
                } else {
                    client.quit();
                    resolve([]);
                }
            });

            function retrieveNextMessage() {
                if (currentMessage <= 0) {
                    // 所有邮件处理完毕
                    client.quit();
                    console.log(`获取到 ${emails.length} 封啾啾邮件`);
                    resolve(emails);
                    return;
                }

                const msgNum = messageList[currentMessage - 1].number;
                console.log(`获取邮件 ${msgNum}/${messageCount}...`);
                client.retr(msgNum);
            }

            client.on('retr', async (status, msgnumber, data, rawdata) => {
                if (status === true) {
                    try {
                        // 解析邮件
                        const parsed = await simpleParser(rawdata);

                        // 检查主题是否包含 [ChirpChirp]
                        if (parsed.subject && parsed.subject.includes('[ChirpChirp]')) {
                            // 提取发件人邮箱
                            const fromEmail = parsed.from.value[0].address;

                            // 如果提供了好友列表，只处理好友的邮件
                            if (friendEmails.length === 0 || friendEmails.includes(fromEmail)) {
                                emails.push({
                                    messageId: parsed.messageId || `msg-${msgnumber}`,
                                    from: fromEmail,
                                    subject: parsed.subject,
                                    body: parsed.text || parsed.html || '',
                                    date: parsed.date || new Date()
                                });
                                console.log(`  ✓ 找到啾啾邮件来自: ${fromEmail}`);
                            } else {
                                console.log(`  - 跳过非好友邮件: ${fromEmail}`);
                            }
                        }
                    } catch (error) {
                        console.error(`解析邮件 ${msgnumber} 失败:`, error.message);
                    }
                }

                // 继续获取下一封邮件
                currentMessage--;
                retrieveNextMessage();
            });

            client.on('quit', () => {
                console.log('POP3连接已关闭');
            });
        });
    }

    /**
     * 删除POP3邮件
     */
    static async deleteEmailPOP3(email, password, host, port, messageNumber) {
        return new Promise((resolve, reject) => {
            console.log(`删除POP3邮件: ${messageNumber}`);

            const client = new POP3Client(port, host, {
                tlserrs: false,
                enabletls: true,
                debug: false
            });

            client.on('error', (err) => {
                reject(new Error(`POP3错误: ${err.message}`));
            });

            client.on('connect', () => {
                client.login(email, password);
            });

            client.on('login', (status) => {
                if (status) {
                    client.dele(messageNumber);
                } else {
                    reject(new Error('POP3认证失败'));
                }
            });

            client.on('dele', (status, msgnumber, data) => {
                if (status) {
                    console.log(`邮件 ${msgnumber} 已标记为删除`);
                    client.quit();
                    resolve({ deleted: true });
                } else {
                    reject(new Error(`删除邮件失败: ${data}`));
                }
            });

            client.on('quit', () => {
                console.log('POP3连接已关闭');
            });
        });
    }
}

module.exports = POP3Handler;
