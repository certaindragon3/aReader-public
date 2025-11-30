/**
 * dyslexia.js
 * 失读症辅助功能模块
 */

(function() {
  // DyslexiaHelper 模块
  window.DyslexiaHelper = {
    // 初始化函数
    init() {
      console.log('Dyslexia Helper: Initializing');
      // 设置消息监听
      this.setupMessageListener();
      
      // 检查初始状态
      this.checkInitialState();
    },
    
    // 检查字体是否可用 - 增强版
    checkFontAvailability() {
      // 创建字体检测元素
      const testElement = document.createElement('span');
      testElement.style.fontFamily = 'OpenDyslexic, monospace'; // 测试OpenDyslexic字体
      testElement.style.fontSize = '16px'; 
      testElement.textContent = 'Font Test';
      testElement.style.position = 'absolute';
      testElement.style.left = '-9999px';
      testElement.style.visibility = 'hidden';
      
      // 添加到文档并测量
      document.body.appendChild(testElement);
      
      // 取得计算样式
      const computedFont = window.getComputedStyle(testElement).fontFamily;
      
      // 检查字体加载是否成功
      let fontLoaded = false;
      
      // 检查计算样式是否包含OpenDyslexic
      if (computedFont.includes('OpenDyslexic')) {
        fontLoaded = true;
      } else {
        // 尝试手动加载字体
        this.loadFontManually();
      }
      
      // 移除测试元素
      document.body.removeChild(testElement);
      
      if (!fontLoaded) {
        console.warn('OpenDyslexic font is not available, falling back to alternatives.');
        
        // 修改自定义属性值来更新为更可能可用的字体
        document.documentElement.style.setProperty('--dyslexia-font', '"Comic Sans MS", "Arial", sans-serif');
        
        // 显示字体缺失通知
        const notification = `
          Dyslexia Support enabled, but the OpenDyslexic font could not be loaded. 
          Using Comic Sans MS as a fallback font. The extension includes OpenDyslexic font files,
          but they may not be loading correctly.
        `;
        
        this.showNotification(notification);
      } else {
        console.log('OpenDyslexic font loaded successfully');
      }
    },
    
    // 尝试手动加载字体
    loadFontManually() {
      try {
        // 创建字体加载样式表 - 使用兼容性更好的 TTF 格式
        const fontStyle = document.createElement('style');
        fontStyle.textContent = `
          @font-face {
            font-family: 'OpenDyslexic';
            src: url(chrome-extension://${chrome.runtime.id}/OpenDyslexic/OpenDyslexic3-Regular.ttf) format('truetype');
            font-weight: normal;
            font-style: normal;
          }

          @font-face {
            font-family: 'OpenDyslexic';
            src: url(chrome-extension://${chrome.runtime.id}/OpenDyslexic/OpenDyslexic3-Bold.ttf) format('truetype');
            font-weight: bold;
            font-style: normal;
          }

          @font-face {
            font-family: 'OpenDyslexic';
            src: url(chrome-extension://${chrome.runtime.id}/OpenDyslexic/OpenDyslexic3-Regular.ttf) format('truetype');
            font-weight: normal;
            font-style: italic;
          }

          @font-face {
            font-family: 'OpenDyslexic';
            src: url(chrome-extension://${chrome.runtime.id}/OpenDyslexic/OpenDyslexic3-Bold.ttf) format('truetype');
            font-weight: bold;
            font-style: italic;
          }
        `;
        document.head.appendChild(fontStyle);

        console.log('Attempted to manually inject font-face rules with TTF format');
        return true;
      } catch (error) {
        console.error('Error manually loading OpenDyslexic font:', error);
        return false;
      }
    },
    
    // 设置消息监听器
    setupMessageListener() {
      chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
        console.log('Dyslexia Helper received message:', message);
        
        if (message.type === 'getContentState') {
          // 包含失读症支持状态信息
          const state = {
            dyslexiaActive: document.body.classList.contains('dyslexia-support-active')
          };
          
          // 如果是专门针对dyslexia模块的请求
          if (message.script === 'dyslexia') {
            console.log("Dyslexia Helper sending state:", state);
            sendResponse(state);
          } else if (!message.script) {
            // 如果是一般请求，也返回失读症状态
            const combinedState = Object.assign({}, message.currentState || {}, state);
            console.log("Dyslexia Helper sending combined state:", combinedState);
            sendResponse(combinedState);
          }
        } else if (message.type === 'stateUpdate') {
          console.log("Dyslexia Helper processing state update:", message);
          
          // 处理失读症支持状态
          if (message.hasOwnProperty('dyslexiaActive') && document.body.classList.contains('reader-mode-active')) {
            // 预先检查ADHD状态，确保互斥性
            if (message.dyslexiaActive && document.body.classList.contains('adhd-active')) {
              console.log("Dyslexia Helper detected conflict with ADHD Support, disabling ADHD first");
              // 如果ADHD支持也开启，先关闭它
              if (window.ADHDHelper && typeof window.ADHDHelper.apply === 'function') {
                window.ADHDHelper.apply(false);
              }
            }
            
            // 只在消息明确包含dyslexiaActive属性并且阅读模式激活时才处理
            if (message.dyslexiaActive && !document.body.classList.contains('dyslexia-support-active')) {
              // 如果应该启用失读症支持但当前未启用，则启用它
              console.log("Dyslexia Helper applying active state");
              this.apply(true);
            } else if (!message.dyslexiaActive && document.body.classList.contains('dyslexia-support-active')) {
              // 如果应该关闭失读症支持但当前已启用，则关闭它
              console.log("Dyslexia Helper applying inactive state");
              this.apply(false);
            }
          }
        } else if (message.type === 'toggleDyslexiaSupport') {
          console.log("Dyslexia Helper toggle request:", message.enabled);
          
          // 如果正在启用失读症支持，确保ADHD支持先关闭
          if (message.enabled && document.body.classList.contains('adhd-active')) {
            console.log("Dyslexia Helper disabling ADHD Support first");
            // 如果ADHD支持模块存在，先关闭它
            if (window.ADHDHelper && typeof window.ADHDHelper.apply === 'function') {
              window.ADHDHelper.apply(false);
            }
          }
          
          // 应用失读症状态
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
        
        if (response?.dyslexiaActive && document.body.classList.contains('reader-mode-active')) {
          this.apply(true);
        }
      });
    },
    
    // 显示通知
    showNotification(message) {
      // 创建通知元素
      const notification = document.createElement('div');
      notification.className = 'dyslexia-notification';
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
    
    // 应用失读症辅助功能
    apply(isEnabled) {
      console.log(`Dyslexia Helper: ${isEnabled ? 'Enabling' : 'Disabling'}`);
      
      // 确保在阅读模式下
      if (!document.body.classList.contains('reader-mode-active')) {
        console.log('Dyslexia Helper: Reader mode not active, cannot apply');
        return;
      }

      if (isEnabled) {
        
        // 应用失读症支持样式
        document.body.classList.add('dyslexia-support-active');
        
        // 语言属性和字体加载检查
        this.addLanguageAttributes();
        
        // 字体加载检查
        this.checkFontAvailability();
        
        console.log('Dyslexia Helper: Applied formatting');
      } else {
        // 移除失读症支持样式
        document.body.classList.remove('dyslexia-support-active');
        console.log('Dyslexia Helper: Removed formatting');
      }
    },
    
    // 添加语言属性
    addLanguageAttributes() {
      // 支持更复杂的英文检测
      // 更智能的英文语言检测：如果文本中的英文单词比例超过60%，则认为是英文
      function isEnglishText(text) {
        if (!text || text.trim().length < 10) return false;
        
        // 英文单词的严格匹配
        const englishWordRegex = /\b[a-zA-Z]+\b/g;
        
        // 中文字符的匹配
        const chineseCharRegex = /[\u4e00-\u9fa5]/g;
        
        // 抽取所有匹配的英文单词
        const englishWords = text.match(englishWordRegex) || [];
        
        // 检查是否包含中文字符
        const hasChineseChars = chineseCharRegex.test(text);
        
        // 如果有中文字符，且英文单词少于10个，则不认为是英文文本
        if (hasChineseChars && englishWords.length < 10) {
          return false;
        }
        
        // 计算单词数量与文本长度的比例
        const wordDensity = englishWords.length / text.length;
        
        // 如果存在足够的英文单词密度（比例超过0.1），则认为是英文
        return wordDensity > 0.1 && englishWords.length >= 5;
      }
      
      // 获取所有文本节点
      const textNodes = [];
      const walker = document.createTreeWalker(
        document.querySelector('.reader-content'),
        NodeFilter.SHOW_TEXT,
        null,
        false
      );
      
      let node;
      while (node = walker.nextNode()) {
        if (node.nodeValue.trim() && node.parentNode.nodeName !== 'SCRIPT' && node.parentNode.nodeName !== 'STYLE') {
          textNodes.push(node);
        }
      }
      
      // 为每个文本节点的父元素设置语言属性
      textNodes.forEach(textNode => {
        const text = textNode.nodeValue.trim();
        if (text && isEnglishText(text)) {
          // 如果是英文文本，设置lang="en"
          textNode.parentNode.setAttribute('lang', 'en');
        }
      });
      
      // 为特定元素添加语言属性
      const potentialEnglishElements = document.querySelectorAll('h1, h2, h3, h4, h5, h6, p, li, td, th');
      potentialEnglishElements.forEach(element => {
        if (!element.hasAttribute('lang') && isEnglishText(element.textContent)) {
          element.setAttribute('lang', 'en');
        }
      });
    },
    
    // 清除状态
    clear() {
      // 移除失读症支持样式类
      document.body.classList.remove('dyslexia-support-active');
      
      // 安全地移除所有添加的lang="en"属性
      try {
        if (document.querySelector('.reader-content')) {
          // 清除为英文添加的lang属性
          document.querySelectorAll('[lang="en"]').forEach(element => {
            try {
              element.removeAttribute('lang');
            } catch (e) {
              console.error('Error removing lang attribute:', e);
            }
          });
          
          console.log('Dyslexia Helper: Cleared all language attributes');
        }
      } catch (error) {
        console.error('Error clearing language attributes:', error);
      }
    }
  };

  // 初始化
  window.DyslexiaHelper.init();
})();