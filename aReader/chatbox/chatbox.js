/**
 * chatbox.js
 * 负责管理聊天框的创建、显示、隐藏和与后端API的交互
 */

/**
 * 简单的Markdown解析器
 * 将常见的Markdown语法转换为HTML
 */
function parseMarkdown(text) {
  if (!text) return '';

  // 安全处理特殊字符
  text = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  // 代码块
  text = text.replace(/```(.*?)\n([\s\S]*?)```/g, function(match, language, code) {
    return `<pre><code class="language-${language || 'text'}">${code.trim()}</code></pre>`;
  });

  // 行内代码
  text = text.replace(/`([^`]+)`/g, '<code>$1</code>');

  // 标题
  text = text.replace(/^# (.*$)/gm, '<h1>$1</h1>');
  text = text.replace(/^## (.*$)/gm, '<h2>$1</h2>');
  text = text.replace(/^### (.*$)/gm, '<h3>$1</h3>');
  text = text.replace(/^#### (.*$)/gm, '<h4>$1</h4>');
  text = text.replace(/^##### (.*$)/gm, '<h5>$1</h5>');
  text = text.replace(/^###### (.*$)/gm, '<h6>$1</h6>');

  // 粗体
  text = text.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
  text = text.replace(/__(.*?)__/g, '<strong>$1</strong>');

  // 斜体
  text = text.replace(/\*(.*?)\*/g, '<em>$1</em>');
  text = text.replace(/_(.*?)_/g, '<em>$1</em>');

  // 引用
  text = text.replace(/^\> (.*$)/gm, '<blockquote>$1</blockquote>');

  // 水平线
  text = text.replace(/^\-\-\-$/gm, '<hr>');
  text = text.replace(/^\*\*\*$/gm, '<hr>');

  // 有序列表
  text = text.replace(/^\d+\. (.*)$/gm, '<ol><li>$1</li></ol>');
  // 合并相邻的有序列表项
  text = text.replace(/<\/ol>\s*<ol>/g, '');

  // 无序列表
  text = text.replace(/^[\*\-] (.*)$/gm, '<ul><li>$1</li></ul>');
  // 合并相邻的无序列表项
  text = text.replace(/<\/ul>\s*<ul>/g, '');

  // 图片 ![alt](src "title")
  text = text.replace(/!\[(.*?)\]\((.*?)( ".*?")?\)/g, function(match, alt, src, title) {
    title = title ? title.replace(/^ "/, '').replace(/"$/, '') : alt;
    return `<img src="${src}" alt="${alt}" title="${title}">`;
  });

  // 链接 [text](href "title")
  text = text.replace(/\[(.*?)\]\((.*?)( ".*?")?\)/g, function(match, text, href, title) {
    title = title ? ` title="${title.replace(/^ "/, '').replace(/"$/, '')}"` : '';
    return `<a href="${href}"${title} target="_blank">${text}</a>`;
  });

  // 表格（简单实现）
  const tableRegex = /^\|(.*)\|\s*\n\|\s*[-:]+[-| :]*\|\s*\n((.*\|\s*\n)+)/gm;
  text = text.replace(tableRegex, function(match, header, rows) {
    const headers = header.split('|').map(h => h.trim()).filter(Boolean);
    const tableRows = rows.trim().split('\n');
    
    let tableHTML = '<table><thead><tr>';
    // 处理表头
    headers.forEach(h => {
      tableHTML += `<th>${h}</th>`;
    });
    tableHTML += '</tr></thead><tbody>';
    
    // 处理行
    tableRows.forEach(row => {
      const cells = row.split('|').map(cell => cell.trim()).filter(Boolean);
      tableHTML += '<tr>';
      cells.forEach(cell => {
        tableHTML += `<td>${cell}</td>`;
      });
      tableHTML += '</tr>';
    });
    
    tableHTML += '</tbody></table>';
    return tableHTML;
  });

  // 任务列表
  text = text.replace(/- \[([ x])\] (.*)/g, function(match, checked, content) {
    const isChecked = checked === 'x' ? 'checked' : '';
    return `<div class="task-list-item"><input type="checkbox" ${isChecked} disabled> ${content}</div>`;
  });

  // 段落（需要处理多行文本）
  const paragraphs = text.split(/\n\n+/);
  return paragraphs.map(p => {
    // 如果段落不是以HTML标签开始的，则添加<p>标签
    if (!/^<(\w+)>/.test(p.trim()) && p.trim().length > 0) {
      // 保留行内换行符
      return `<p>${p.replace(/\n/g, '<br>')}</p>`;
    }
    return p;
  }).join('\n');
}

(function() {
  // 管理 chatbox 的状态和 UI
  window.ChatboxManager = {
    initialized: false,
    isLoading: false,
    
    async init() {
      // 检查是否已经初始化过
      if (this.initialized) return;
      
      // 使用消息传递获取标签页状态
      chrome.runtime.sendMessage({
        type: 'getTabState'
      }, async (response) => {
        if (chrome.runtime.lastError) {
          console.error('Error getting tab state:', chrome.runtime.lastError);
          return;
        }
        
        if (response?.chatboxEnabled) {
          await this.create();
        }
        
        this.initialized = true;
      });
    },

    async create() {
      if (!document.querySelector('.reader-chatbox')) {
        // 创建chatbox容器
        const chatbox = document.createElement('div');
        chatbox.className = 'reader-chatbox';
        
        // 添加初始HTML结构
        chatbox.innerHTML = `
          <div class="chatbox-header">
            <span class="chatbox-title">Chat Assistant</span>
            <button class="chatbox-close">&times;</button>
          </div>
          <div class="chatbox-summary-container">
            <h3>Summary</h3>
            <div class="chatbox-summary">
              <div class="chatbox-loading">Summarizing...</div>
            </div>
          </div>
          <div class="chatbox-conversation">
            <!-- chat message would be presented here -->
          </div>
          <div class="chatbox-input-container">
            <textarea class="chatbox-input" placeholder="Ask questions about this page..."></textarea>
            <button class="chatbox-send"></button>
          </div>
        `;
        
        document.body.appendChild(chatbox);

        // 绑定事件处理程序
        this.bindEvents(chatbox);
        
        // 直接创建所需的对象，不尝试注入脚本
        this.createDependencies();
        
        // 使用 setTimeout 确保过渡动画正常工作
        setTimeout(() => {
          chatbox.classList.add('active');
          document.body.classList.add('with-chatbox');
          this.adjustPageLayout(true);
          
          // 加载聊天历史并获取摘要
          this.loadChatData();
        }, 100);
      }
    },

    remove() {
      const chatbox = document.querySelector('.reader-chatbox');
      if (chatbox) {
        // 先移除active类，触发渐变动画
        chatbox.classList.remove('active');
        
        // 调整页面布局
        this.adjustPageLayout(false);
        
        // 在动画结束后完全移除元素
        setTimeout(() => {
          chatbox.remove();
          
          // 再次清理所有样式来确保与阅读器模式兼容
          if (window.originalElementStyles) {
            document.body.querySelectorAll('body > *').forEach(element => {
              const originalStyles = window.originalElementStyles.get(element);
              if (originalStyles) {
                element.style.width = originalStyles.width || '';
                element.style.marginRight = originalStyles.marginRight || '';
                element.style.transition = originalStyles.transition || '';
              }
            });
          }
        }, 300);
      }
    },

    //调整页面布局的方法
    adjustPageLayout(enable) {
      // 存储页面原始元素的样式状态
      if (!window.originalElementStyles) {
        window.originalElementStyles = new WeakMap();
      }
      
      // 获取所有非chatbox元素
      const elements = document.body.querySelectorAll('body > *:not(.reader-chatbox)');
      
      elements.forEach(element => {
        // 如果是首次设置，保存元素的原始样式
        if (!window.originalElementStyles.has(element)) {
          window.originalElementStyles.set(element, {
            width: element.style.width,
            marginRight: element.style.marginRight,
            transition: element.style.transition
          });
        }
        
        if (enable) {
          // 添加chatbox样式
          element.style.transition = 'width 0.3s ease, margin-right 0.3s ease';
          element.style.width = 'calc(75% - 20px)';
          element.style.marginRight = '25%';
        } else {
          // 恢复元素的原始样式
          const originalStyles = window.originalElementStyles.get(element);
          
          // 先设置过渡
          element.style.transition = 'width 0.3s ease, margin-right 0.3s ease';
          
          // 恢复原始宽度和边距
          element.style.width = originalStyles.width || '';
          element.style.marginRight = originalStyles.marginRight || '';
          
          // 在过渡结束后完全清除样式
          setTimeout(() => {
            // 如果chatbox已经关闭，确保完全恢复原始样式
            if (!document.querySelector('.reader-chatbox.active')) {
              element.style.width = originalStyles.width || '';
              element.style.marginRight = originalStyles.marginRight || '';
              element.style.transition = originalStyles.transition || '';
            }
          }, 300);
        }
      });
      
      // 更新body的类名状态，确保CSS样式也能正确应用
      if (enable) {
        document.body.classList.add('with-chatbox');
      } else {
        document.body.classList.remove('with-chatbox');
        
        // 增加一个额外的清理机制，在关闭chatbox后再次检查并清理任何残留样式
        setTimeout(() => {
          if (!document.querySelector('.reader-chatbox.active')) {
            elements.forEach(element => {
              const originalStyles = window.originalElementStyles.get(element);
              if (originalStyles) {
                element.style.width = originalStyles.width || '';
                element.style.marginRight = originalStyles.marginRight || '';
                element.style.transition = originalStyles.transition || '';
              }
            });
          }
        }, 500);
      }
    },
    
    // 直接创建依赖对象而不是注入脚本
    createDependencies() {
      // 创建ChatStorage
      if (!window.ChatStorage) {
        window.ChatStorage = {
          chatData: {
            messages: [],
            summary: null,
            pageUrl: window.location.href,
            pageTitle: document.title,
            lastUpdated: new Date().toISOString()
          },
          
          addMessage(role, content, metadata = {}) {
            const message = {
              id: Date.now().toString(),
              role,
              content,
              timestamp: new Date().toISOString(),
              ...metadata
            };
            
            this.chatData.messages.push(message);
            this.chatData.lastUpdated = message.timestamp;
            
            // 保存到background.js
            this.saveToBackground();
            
            return message;
          },
          
          getMessages() {
            return [...this.chatData.messages];
          },
          
          setSummary(summary) {
            this.chatData.summary = summary;
            this.chatData.lastUpdated = new Date().toISOString();
            
            // 保存到background.js
            this.saveToBackground();
          },
          
          getSummary() {
            return this.chatData.summary;
          },
          
          clearChat() {
            this.chatData.messages = [];
            this.chatData.lastUpdated = new Date().toISOString();
            
            // 保存到background.js
            this.saveToBackground();
          },
          
          getPageUrl() {
            return this.chatData.pageUrl;
          },
          
          getPageTitle() {
            return this.chatData.pageTitle;
          },
          
          // 保存到background.js
          saveToBackground() {
            chrome.runtime.sendMessage({
              type: 'updateChatData',
              chatData: this.chatData
            });
          },
          
          // 从background.js加载
          loadFromBackground() {
            return new Promise((resolve) => {
              chrome.runtime.sendMessage({
                type: 'getChatData'
              }, (response) => {
                if (chrome.runtime.lastError) {
                  console.error('Error getting chat data:', chrome.runtime.lastError);
                  resolve(this.chatData);
                  return;
                }
                
                if (response && response.chatData) {
                  // 仅当当前URL与存储的URL匹配时才加载数据
                  if (response.chatData.pageUrl === window.location.href) {
                    this.chatData = response.chatData;
                  }
                }
                
                resolve(this.chatData);
              });
            });
          }
        };
        console.log("ChatStorage已创建");
      }
      
      // 创建ChatApiService
      if (!window.ChatApiService) {
        window.ChatApiService = {
          baseUrl: 'https://areader.jiesen-huang.com/api',
          
          setBaseUrl(url) {
            this.baseUrl = url;
          },
          
          extractMainContent() {
            // 尝试使用各种选择器找到页面主要内容
            const contentSelectors = [
              'article',
              'main',
              '.article-content',
              '.post-content',
              '#content-main',
              '[role="main"]',
              '.entry-content',
              '.post',
              '.content',
              '#content'
            ];
            
            let contentElement = null;
            
            // 尝试每个选择器
            for (const selector of contentSelectors) {
              const element = document.querySelector(selector);
              if (element && element.textContent.trim().length > 150) { // 确保有足够的内容
                contentElement = element;
                break;
              }
            }
            
            // 如果没有找到合适的元素，使用body中最长文本内容的div
            if (!contentElement) {
              const divs = document.querySelectorAll('div');
              let maxLength = 150; // 最小内容长度阈值
              
              for (const div of divs) {
                const text = div.textContent.trim();
                if (text.length > maxLength) {
                  maxLength = text.length;
                  contentElement = div;
                }
              }
            }
            
            // 提取主要文本内容并清理
            let mainContent = contentElement ? contentElement.textContent : document.body.textContent;
            
            // 基本清理
            mainContent = mainContent
              .replace(/\\s+/g, ' ')      // 替换多余空白
              .replace(/\\n+/g, '\n')     // 规范化换行
              .trim();
            
            return mainContent;
          },
          
          async fetchSummary() {
            try {
              // 提取页面主要内容
              const mainContent = this.extractMainContent();
              const pageTitle = document.title;
              const pageUrl = window.location.href;
              
              console.log("Sending summarize request to:", `${this.baseUrl}/summarize`);
              
              // 发送到后端API
              const response = await fetch(`${this.baseUrl}/summarize`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                  content: mainContent,
                  title: pageTitle,
                  url: pageUrl
                })
              });
              
              if (!response.ok) {
                throw new Error(`API错误: ${response.status}`);
              }
              
              const data = await response.json();
              return data.summary;
              
            } catch (error) {
              console.error('获取摘要失败:', error);
              throw error;
            }
          },
          
          async sendMessage(message, history = []) {
            try {
              // 提取页面上下文（如果尚未包含在历史记录中）
              const pageContext = this.extractMainContent();
              const pageTitle = document.title;
              const pageUrl = window.location.href;
              
              console.log("Sending chat request to:", `${this.baseUrl}/chat`);
              
              // 发送到后端API
              const response = await fetch(`${this.baseUrl}/chat`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                  message: message,
                  history: history,
                  context: pageContext,
                  title: pageTitle,
                  url: pageUrl
                })
              });
              
              if (!response.ok) {
                throw new Error(`API错误: ${response.status}`);
              }
              
              const data = await response.json();
              return data.response;
              
            } catch (error) {
              console.error('发送消息失败:', error);
              throw error;
            }
          }
        };
        console.log("ChatApiService已创建");
      }
    },
    
    // 绑定UI事件
    bindEvents(chatbox) {
      // 关闭按钮
      const closeButton = chatbox.querySelector('.chatbox-close');
      closeButton.addEventListener('click', () => {
        // 使用消息传递更新状态
        chrome.runtime.sendMessage({
          type: 'updateTabState',
          state: {
            chatboxEnabled: false
          }
        });
        
        this.remove();
      });
      
      // 发送按钮
      const sendButton = chatbox.querySelector('.chatbox-send');
      const inputField = chatbox.querySelector('.chatbox-input');
      
      const sendMessage = async () => {
        const message = inputField.value.trim();
        if (!message || this.isLoading) return;
        
        this.isLoading = true;
        
        // 清空输入框
        inputField.value = '';
        
        try {
          // 检查依赖是否可用
          if (!window.ChatStorage || !window.ChatApiService) {
            console.error("ChatStorage或ChatApiService未定义");
            this.addMessageToUI('error', '系统未准备好，请稍后再试。');
            this.isLoading = false;
            return;
          }
          
          // 添加用户消息到UI和存储
          this.addMessageToUI('user', message);
          window.ChatStorage.addMessage('user', message);
          
          // 显示加载指示器
          this.addLoadingMessage();
          
          // 获取聊天历史以提供上下文
          const history = window.ChatStorage.getMessages();
          
          // 发送到API并获取回复
          const response = await window.ChatApiService.sendMessage(message, history);
          
          // 移除加载指示器
          this.removeLoadingMessage();
          
          // 添加助手回复到UI和存储
          this.addMessageToUI('assistant', response);
          window.ChatStorage.addMessage('assistant', response);
        } catch (error) {
          console.error('发送消息失败:', error);
          
          // 移除加载指示器
          this.removeLoadingMessage();
          
          // 显示错误消息
          this.addMessageToUI('error', '发送消息时出错。请重试。');
        } finally {
          this.isLoading = false;
        }
      };
      
      // 点击发送按钮发送消息
      sendButton.addEventListener('click', sendMessage);
      
      // 按回车键发送消息（按Shift+Enter添加换行）
      inputField.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          sendMessage();
        }
      });
    },
    
    // 加载聊天数据和摘要
    async loadChatData() {
      try {
        console.log("开始加载聊天数据");
        
        // 检查依赖是否可用
        if (!window.ChatStorage || !window.ChatApiService) {
          console.error("ChatStorage或ChatApiService未定义");
          const summaryContainer = document.querySelector('.chatbox-summary');
          if (summaryContainer) {
            summaryContainer.innerHTML = `<p>系统未准备好，请刷新页面重试。</p>`;
          }
          return;
        }
        
        // 从background.js加载数据
        await window.ChatStorage.loadFromBackground();
        console.log("从background加载的数据:", window.ChatStorage.chatData);
        
        // 显示现有消息
        const messages = window.ChatStorage.getMessages();
        const conversationContainer = document.querySelector('.chatbox-conversation');
        if (conversationContainer) {
          conversationContainer.innerHTML = ''; // 清空容器
          
          messages.forEach(msg => {
            this.addMessageToUI(msg.role, msg.content);
          });
        }
        
        // 检查是否已有摘要
        let summary = window.ChatStorage.getSummary();
        console.log("获取到的摘要:", summary);
        
        if (!summary) {
          // 获取新摘要
          try {
            console.log("开始获取新摘要");
            summary = await window.ChatApiService.fetchSummary();
            console.log("获取到的新摘要:", summary);
            window.ChatStorage.setSummary(summary);
          } catch (error) {
            console.error('获取摘要失败:', error);
            summary = "无法生成页面摘要。请稍后再试。";
          }
        }
        
        // 显示摘要（支持Markdown）
        const summaryContainer = document.querySelector('.chatbox-summary');
        if (summaryContainer) {
          // 检测是否为Markdown格式
          const hasMarkdown = /([*_#>\[\]`\-\+\|]|```)/g.test(summary);
          
          if (hasMarkdown) {
            // 使用parseMarkdown函数解析摘要中的Markdown
            summaryContainer.innerHTML = `<div class="markdown-content">${parseMarkdown(summary)}</div>`;
          } else {
            summaryContainer.innerHTML = `<p>${summary}</p>`;
          }
        }
        
      } catch (error) {
        console.error('加载聊天数据失败:', error);
        // 显示错误信息
        const summaryContainer = document.querySelector('.chatbox-summary');
        if (summaryContainer) {
          summaryContainer.innerHTML = `<p>加载数据时出错。请刷新页面重试。</p>`;
        }
      }
    },
    
    // 向UI添加消息
    addMessageToUI(role, content) {
      const conversationContainer = document.querySelector('.chatbox-conversation');
      if (!conversationContainer) return;
      
      const messageElement = document.createElement('div');
      
      // 根据角色设置类名
      messageElement.className = `chatbox-message ${role}-message`;
      
      // 设置消息内容
      messageElement.innerHTML = `
        <div class="message-avatar ${role}-avatar"></div>
        <div class="message-content">${this.formatMessage(content)}</div>
      `;
      
      // 添加到容器并滚动到底部
      conversationContainer.appendChild(messageElement);
      conversationContainer.scrollTop = conversationContainer.scrollHeight;
    },
    
    // 添加加载中指示器
    addLoadingMessage() {
      const conversationContainer = document.querySelector('.chatbox-conversation');
      if (!conversationContainer) return;
      
      const loadingElement = document.createElement('div');
      loadingElement.className = 'chatbox-message assistant-message loading-message';
      loadingElement.innerHTML = `
        <div class="message-avatar assistant-avatar"></div>
        <div class="message-content">
          <div class="loading-dots">
            <span></span><span></span><span></span>
          </div>
        </div>
      `;
      
      conversationContainer.appendChild(loadingElement);
      conversationContainer.scrollTop = conversationContainer.scrollHeight;
    },
    
    // 移除加载中指示器
    removeLoadingMessage() {
      const loadingMessage = document.querySelector('.loading-message');
      if (loadingMessage) {
        loadingMessage.remove();
      }
    },
    
    // 格式化消息内容（解析Markdown）
    formatMessage(content) {
      if (!content) return '';
      
      // 检测是否为Markdown格式
      const hasMarkdown = /([*_#>\[\]`\-\+\|]|```)/g.test(content);
      
      if (hasMarkdown) {
        // 使用parseMarkdown函数解析Markdown
        return `<div class="markdown-content">${parseMarkdown(content)}</div>`;
      } else {
        // 仍保留基本的格式化（为非Markdown内容）
        return content
          .replace(/\n/g, '<br>')
          .replace(/(https?:\/\/[^\s]+)/g, '<a href="$1" target="_blank">$1</a>');
      }
    }
  };

  // 消息监听器
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    console.log("Chatbox.js received message:", message);
    
    switch (message.type) {
      case 'getContentState':
        // 检测当前 chatbox 状态并返回
        // 注意：只返回与 chatbox 相关的状态，不要干扰其他功能
        const chatboxActive = !!document.querySelector('.reader-chatbox.active');
        sendResponse({chatboxEnabled: chatboxActive});
        break;
        
      case 'getChatboxState':
        // 专门为popup获取chatbox状态的消息
        const chatboxEnabled = !!document.querySelector('.reader-chatbox.active');
        sendResponse({chatboxEnabled: chatboxEnabled});
        break;
        
      case 'stateUpdate':
        // 同步chatbox状态
        if (message.hasOwnProperty('chatboxEnabled')) {
          // 只在消息明确包含chatboxEnabled属性时才处理
          if (message.chatboxEnabled) {
            // 如果chatbox应该启用但未显示
            if (!document.querySelector('.reader-chatbox.active')) {
              window.ChatboxManager.create();
            }
          } else {
            // 如果chatbox应该禁用但已显示
            if (document.querySelector('.reader-chatbox.active')) {
              window.ChatboxManager.remove();
            }
          }
        }
        
        // 检查是否有阅读器模式状态更新
        if (message.hasOwnProperty('readerEnabled')) {
          // 如果阅读器模式发生变化，确保清理所有样式
          if (!document.querySelector('.reader-chatbox.active') && window.originalElementStyles) {
            // 当没有chatbox活动时，恢复原始样式
            document.body.querySelectorAll('body > *').forEach(element => {
              const originalStyles = window.originalElementStyles.get(element);
              if (originalStyles) {
                element.style.width = originalStyles.width || '';
                element.style.marginRight = originalStyles.marginRight || '';
                element.style.transition = originalStyles.transition || '';
              }
            });
          }
        }
        break;
        
      case 'toggleChatbox':
        if (message.enabled) {
          window.ChatboxManager.create();
        } else {
          window.ChatboxManager.remove();
        }
        sendResponse({ success: true });
        break;
    }
    
    return true; // 保持消息通道开放以异步回复
  });

  // 初始化
  window.ChatboxManager.init();
})();
