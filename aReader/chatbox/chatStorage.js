/**
 * ChatStorage.js
 * 用于管理聊天数据的存储、持久化和检索
 */

class ChatStorage {
    constructor() {
      // 初始化存储结构
      this.initStorage();
      
      // 将方法绑定到实例
      this.addMessage = this.addMessage.bind(this);
      this.getMessages = this.getMessages.bind(this);
      this.clearChat = this.clearChat.bind(this);
      this.setSummary = this.setSummary.bind(this);
      this.getSummary = this.getSummary.bind(this);
      this.saveToTabState = this.saveToTabState.bind(this);
      this.loadFromTabState = this.loadFromTabState.bind(this);
    }
  
    /**
     * 初始化存储结构
     */
    initStorage() {
      this.chatData = {
        messages: [],
        summary: null,
        pageUrl: window.location.href,
        pageTitle: document.title,
        lastUpdated: new Date().toISOString()
      };
    }
  
    /**
     * 添加新消息到聊天历史
     * @param {string} role - 消息发送者角色 ('user' 或 'assistant')
     * @param {string} content - 消息内容
     * @param {Object} metadata - 可选的消息元数据
     * @returns {Object} 新添加的消息对象
     */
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
      
      // 保存到标签页状态
      this.saveToTabState();
      
      return message;
    }
  
    /**
     * 获取当前聊天的所有消息
     * @returns {Array} 消息数组
     */
    getMessages() {
      return [...this.chatData.messages];
    }
  
    /**
     * 设置网页内容摘要
     * @param {string} summary - 网页内容摘要
     */
    setSummary(summary) {
      this.chatData.summary = summary;
      this.chatData.lastUpdated = new Date().toISOString();
      
      // 保存到标签页状态
      this.saveToTabState();
    }
  
    /**
     * 获取网页内容摘要
     * @returns {string|null} 网页内容摘要
     */
    getSummary() {
      return this.chatData.summary;
    }
  
    /**
     * 清除当前聊天历史记录，但保留摘要
     */
    clearChat() {
      this.chatData.messages = [];
      this.chatData.lastUpdated = new Date().toISOString();
      
      // 保存到标签页状态
      this.saveToTabState();
    }
  
    /**
     * 获取当前页面URL
     * @returns {string} 当前页面URL
     */
    getPageUrl() {
      return this.chatData.pageUrl;
    }
  
    /**
     * 获取当前页面标题
     * @returns {string} 当前页面标题
     */
    getPageTitle() {
      return this.chatData.pageTitle;
    }
  
    /**
     * 保存聊天数据到标签页状态
     * @private
     */
    saveToTabState() {
      // 确保当前是在扩展环境中
      if (typeof chrome !== 'undefined' && chrome.runtime) {
        chrome.tabs.query({active: true, currentWindow: true}, (tabs) => {
          if (tabs.length === 0) return;
          
          chrome.runtime.sendMessage({
            type: 'updateTabState',
            tabId: tabs[0].id,
            state: {
              chatData: this.chatData
            }
          });
        });
      }
    }
  
    /**
     * 从标签页状态加载聊天数据
     * @returns {Promise} 完成加载的Promise
     */
    loadFromTabState() {
      return new Promise((resolve, reject) => {
        // 确保当前是在扩展环境中
        if (typeof chrome !== 'undefined' && chrome.runtime) {
          chrome.tabs.query({active: true, currentWindow: true}, (tabs) => {
            if (tabs.length === 0) {
              reject(new Error('No active tab found'));
              return;
            }
            
            chrome.runtime.sendMessage({
              type: 'getTabState',
              tabId: tabs[0].id
            }, (response) => {
              if (chrome.runtime.lastError) {
                reject(chrome.runtime.lastError);
                return;
              }
              
              if (response && response.chatData) {
                // 仅当当前URL与存储的URL匹配时才加载数据
                if (response.chatData.pageUrl === window.location.href) {
                  this.chatData = response.chatData;
                } else {
                  // URL不匹配，重新初始化存储
                  this.initStorage();
                }
              } else {
                // 没有存储的数据，初始化新的存储
                this.initStorage();
              }
              
              resolve(this.chatData);
            });
          });
        } else {
          // 非扩展环境，初始化新的存储
          this.initStorage();
          resolve(this.chatData);
        }
      });
    }
  }
  
  // 导出单例实例
  window.ChatStorage = new ChatStorage();