/**
 * adhd.js
 * 负责ADHD辅助功能的实现
 */

(function() {
  // 保存原始内容以便恢复
  const originalContentMap = new Map();
  
  // 统一的ADHD辅助功能实现
  window.ADHDHelper = {
    /**
     * 根据单词长度计算应该加粗的字母数量
     * 基于 Bionic Reading 技术和认知科学研究
     * @param {number} wordLength - 单词长度
     * @returns {number} 应该加粗的字母数量
     */
    calculateBoldLength(wordLength) {
      if (wordLength <= 1) return 1;        // 'a' → 'a' (100%)
      if (wordLength === 2) return 1;       // 'is' → 'is' (50%)
      if (wordLength === 3) return 2;       // 'the' → 'the' (67%)
      if (wordLength === 4) return 2;       // 'word' → 'word' (50%)
      if (wordLength <= 6) return 3;        // 'hello' → 'hello' (50-60%)
      if (wordLength <= 9) return 4;        // 'reading' → 'reading' (44-57%)
      if (wordLength <= 13) return 5;       // 'international' → 'international' (38-50%)
      // 超长词：使用45%的黄金比例，最多加粗6个字母
      return Math.min(6, Math.ceil(wordLength * 0.45));
    },

    /**
     * 处理单个单词，分离标点符号并应用加粗
     * @param {string} word - 原始单词（可能包含标点）
     * @returns {string} 处理后的HTML字符串
     */
    processWord(word) {
      if (!word || word.trim().length === 0) {
        return word;
      }

      // 匹配前置标点、单词主体、后置标点
      const wordPattern = /^([^a-zA-Z0-9]*)([\w\u4e00-\u9fa5]+)([^a-zA-Z0-9]*)$/;
      const match = word.match(wordPattern);

      if (!match) {
        // 如果不匹配模式（可能是纯标点或特殊字符），直接返回
        return `<span class="adhd-word">${word}</span>`;
      }

      const [, prefixPunct, mainWord, suffixPunct] = match;

      // 对于中文，不进行加粗处理（中文没有字母概念）
      if (/[\u4e00-\u9fa5]/.test(mainWord)) {
        return `<span class="adhd-word">${word}</span>`;
      }

      // 计算应该加粗的字母数量
      const boldLength = this.calculateBoldLength(mainWord.length);

      // 构建加粗后的单词
      const boldPart = mainWord.slice(0, boldLength);
      const normalPart = mainWord.slice(boldLength);

      // 返回完整的HTML，包括标点符号
      return `<span class="adhd-word">${prefixPunct}<strong>${boldPart}</strong>${normalPart}${suffixPunct}</span>`;
    },

    // 初始化函数
    init() {
      // 监听消息
      this.setupMessageListener();

      // 检查初始状态
      this.checkInitialState();
    },
    
    // 设置消息监听器
    setupMessageListener() {
      chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
        console.log("ADHD Helper received message:", message);
        
        if (message.type === 'getContentState') {
          // 包含ADHD状态信息
          const state = {
            adhdActive: document.body.classList.contains('adhd-active')
          };
          
          // 如果是专门针对ADHD模块的请求
          if (message.script === 'adhd') {
            console.log("ADHD Helper sending state:", state);
            sendResponse(state);
          } else if (!message.script) {
            // 如果是一般请求，也返回ADHD状态
            const combinedState = Object.assign({}, message.currentState || {}, state);
            console.log("ADHD Helper sending combined state:", combinedState);
            sendResponse(combinedState);
          }
        } else if (message.type === 'stateUpdate') {
          console.log("ADHD Helper processing state update:", message);
          
          // 处理ADHD助手状态
          if (message.hasOwnProperty('adhdActive') && document.body.classList.contains('reader-mode-active')) {
            // 预先检查失读症状态，确保互斥性
            if (message.adhdActive && document.body.classList.contains('dyslexia-support-active')) {
              console.log("ADHD Helper detected conflict with Dyslexia Support, disabling Dyslexia first");
              // 如果失读症支持也开启，先关闭它
              if (window.DyslexiaHelper && typeof window.DyslexiaHelper.apply === 'function') {
                window.DyslexiaHelper.apply(false);
              }
            }
            
            // 只在消息明确包含adhdActive属性并且阅读模式激活时才处理
            if (message.adhdActive && !document.body.classList.contains('adhd-active')) {
              // 如果应该启用ADHD助手但当前未启用，则启用它
              console.log("ADHD Helper applying active state");
              this.apply(true);
            } else if (!message.adhdActive && document.body.classList.contains('adhd-active')) {
              // 如果应该关闭ADHD助手但当前已启用，则关闭它
              console.log("ADHD Helper applying inactive state");
              this.apply(false);
            }
          }
        } else if (message.type === 'toggleADHDHelper') {
          console.log("ADHD Helper toggle request:", message.enabled);
          
          // 如果正在启用ADHD支持，确保失读症支持先关闭
          if (message.enabled && document.body.classList.contains('dyslexia-support-active')) {
            console.log("ADHD Helper disabling Dyslexia Support first");
            // 如果失读症支持模块存在，先关闭它
            if (window.DyslexiaHelper && typeof window.DyslexiaHelper.apply === 'function') {
              window.DyslexiaHelper.apply(false);
            }
          }
          
          // 应用ADHD状态
          this.apply(message.enabled);
          sendResponse({ success: true });
        }
        
        return true; // 保持消息通道开放以异步回复
      });
    },
    
    // 检查初始状态
    checkInitialState() {
      chrome.runtime.sendMessage({ 
        type: 'getTabState'
      }, (response) => {
        if (chrome.runtime.lastError) {
          console.error('Error getting tab state:', chrome.runtime.lastError);
          return;
        }
        
        if (response?.adhdActive && document.body.classList.contains('reader-mode-active')) {
          this.apply(true);
        }
      });
    },
    
    // 显示通知
    showNotification(message) {
      // 创建通知元素
      const notification = document.createElement('div');
      notification.className = 'adhd-notification';
      notification.textContent = message;
      notification.style.cssText = `
        position: fixed;
        top: 20px;
        left: 50%;
        transform: translateX(-50%);
        background-color: #333;
        color: #fff;
        padding: 12px 20px;
        border-radius: 8px;
        z-index: 10000;
        box-shadow: 0 2px 10px rgba(0,0,0,0.2);
        transition: opacity 0.3s ease-in-out, transform 0.3s ease-in-out;
        opacity: 0;
      `;
      
      // 添加到文档
      document.body.appendChild(notification);
      
      // 显示通知
      setTimeout(() => {
        notification.style.opacity = '1';
        notification.style.transform = 'translateX(-50%) translateY(10px)';
      }, 10);
      
      // 3秒后自动隐藏
      setTimeout(() => {
        notification.style.opacity = '0';
        notification.style.transform = 'translateX(-50%) translateY(0)';
        
        // 清理DOM
        setTimeout(() => {
          if (notification.parentNode) {
            notification.parentNode.removeChild(notification);
          }
        }, 300);
      }, 3000);
    },
    
    // 应用ADHD辅助功能
    apply(isEnabled) {
      console.log(`ADHD Helper: ${isEnabled ? 'Enabling' : 'Disabling'}`);
      
      const content = document.querySelector('.reader-content');
      if (!content) {
        console.log('ADHD Helper: No reader content found');
        return;
      }

      if (isEnabled) {
        
        // 先保存所有段落和标题的原始内容，用于恢复
        content.querySelectorAll('p, h1, h2, h3, h4, h5, h6').forEach((element, index) => {
          // 保存原始HTML内容
          if (!originalContentMap.has(element)) {
            originalContentMap.set(element, element.innerHTML);
          }
          
          const text = element.textContent;
          const words = text.split(/\s+/);

          // 使用新的科学黄金比例算法处理每个单词
          const processedWords = words.map(word => this.processWord(word));

          element.innerHTML = processedWords.join(' ');
          element.classList.add('adhd-processed');
        });
        
        // 标记已处理状态
        document.body.classList.add('adhd-active');
        console.log('ADHD Helper: Applied formatting');
      } else {
        // 恢复原始内容
        if (document.body.classList.contains('adhd-active')) {
          // 恢复所有保存的原始内容
          content.querySelectorAll('p, h1, h2, h3, h4, h5, h6').forEach(element => {
            if (originalContentMap.has(element)) {
              element.innerHTML = originalContentMap.get(element);
              element.classList.remove('adhd-processed');
            } else {
              // 如果没有保存的原始内容，尝试移除所有ADHD处理标记
              let originalText = '';
              element.querySelectorAll('.adhd-word').forEach(wordSpan => {
                originalText += wordSpan.textContent + ' ';
              });
              if (originalText) {
                element.innerHTML = originalText.trim();
              }
            }
          });
          
          // 清除所有残留的ADHD标记
          content.querySelectorAll('.adhd-word').forEach(element => {
            const textNode = document.createTextNode(element.textContent);
            element.parentNode.replaceChild(textNode, element);
          });
          
          // 移除标记
          document.body.classList.remove('adhd-active');
          console.log('ADHD Helper: Restored original content');
        } else {
          console.log('ADHD Helper: Not active, nothing to restore');
        }
      }
    },
    
    // 清除状态
    clear() {
      // 清除ADHD处理状态和原始内容映射
      document.body.classList.remove('adhd-active');
      originalContentMap.clear();
    }
  };

  // 初始化
  window.ADHDHelper.init();
})();