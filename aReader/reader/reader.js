/**
 * reader.js
 * 负责阅读器与adhd辅助功能逻辑
 */


(function() {
  // 深色模式检测和颜色管理
function updateBackgroundColor() {
  const isDarkMode = window.matchMedia('(prefers-color-scheme: dark)').matches;
  
  if (isDarkMode) {
    // 深色模式下强制使用深色背景
    document.body.style.setProperty('background-color', '#1a1a1a', 'important');
  } else {
    // 普通模式下使用用户选择的颜色
    const userColor = document.documentElement.style.getPropertyValue('--user-selected-bg-color') 
      || document.documentElement.style.getPropertyValue('--reader-bg-color') 
      || '#ffffff';  // 默认白色背景
    document.body.style.setProperty('background-color', userColor, 'important');
  }
}

  // 监听系统颜色方案变化
  const darkModeMediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
  darkModeMediaQuery.addListener(updateBackgroundColor);

  // 初始化时调用一次
  updateBackgroundColor();

  // 初始化时设置颜色变量
  chrome.storage.local.get(['backgroundColor'], (result) => {
    if (result.backgroundColor) {
      document.documentElement.style.setProperty('--reader-bg-color', result.backgroundColor);
      updateBackgroundColor(); // 立即更新颜色（考虑当前深色模式状态）
    }
  });

  // 启用阅读模式 - 修改为保留chatbox
  function enableReaderMode() {
    // 如果已经启用，不需要重复处理
    if (document.querySelector('.reader-mode-active')) {
      return;
    }

    // 检查是否存在chatbox
    const existingChatbox = document.querySelector('.reader-chatbox');
    
    // 保存原始内容（如果还没有保存）- 排除chatbox
    if (!window._originalContent) {
      // 临时移除chatbox以保存不含chatbox的原始内容
      if (existingChatbox) {
        existingChatbox.remove();
      }
      
      window._originalContent = document.body.innerHTML;
      
      // 如果之前有chatbox，把它放回去
      if (existingChatbox) {
        document.body.appendChild(existingChatbox);
      }
    }

    // 切换到阅读模式
    const article = {
      title: document.title,
      content: findMainContent()
    };

    const readerContainer = document.createElement('div');
    readerContainer.className = 'reader-mode-container';
    
    // 创建临时元素来清理内容
    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = article.content;

    // 清理特殊格式，保留必要的标签
    cleanFormatting(tempDiv);

    readerContainer.innerHTML = `
      <div class="reader-content">
        <h1>${article.title}</h1>
        ${tempDiv.innerHTML}
      </div>
    `;

    // 清空body内容，但保留chatbox
    const chatboxToKeep = existingChatbox ? existingChatbox.cloneNode(true) : null;
    document.body.innerHTML = '';
    
    // 先添加阅读器容器
    document.body.appendChild(readerContainer);
    
    // 如果存在chatbox，重新添加它
    if (chatboxToKeep) {
      document.body.appendChild(chatboxToKeep);
      document.body.classList.add('with-chatbox');
      
      // 重新绑定chatbox事件
      if (window.ChatboxManager) {
        window.ChatboxManager.bindEvents(chatboxToKeep);
      }
    }
    
    document.body.classList.add('reader-mode-active');

    // 获取当前标签页状态，检查是否需要应用ADHD辅助
    chrome.runtime.sendMessage({ 
      type: 'getTabState',
      tabId: chrome.devtools ? chrome.devtools.inspectedWindow.tabId : null 
    }, (response) => {
      if (chrome.runtime.lastError) {
        console.error('Error getting tab state:', chrome.runtime.lastError);
        return;
      }
      
        // 如果需要开启ADHD辅助，检查模块是否存在后才调用
        if (response?.adhdActive) {
          if (window.ADHDHelper && typeof window.ADHDHelper.apply === 'function') {
            window.ADHDHelper.apply(true);
          } else {
            console.error('ADHD Helper module not available or not fully loaded');
          }
        }
    });
  }

  // 寻找主要内容
  function findMainContent() {
    // 优化的内容识别器列表，包含更多的常见选择器
    const contentSelectors = [
      'article',
      'main',
      '.article-content',
      '.post-content',
      '#content-main',
      '[role="main"]',
      '.entry-content',
      '.post-entry',
      '.post-body',
      '.blog-post-content',
      '.story-content',
      '.page-content',
      '.content-body',
      '.main-content',
      '.article-body',
      '.article',
      '.post',
      '.content'
    ];
    
    // 首先尝试使用选择器找到内容
    for (const selector of contentSelectors) {
      const content = document.querySelector(selector);
      if (content && content.innerText.length > 500) { // 确保找到的内容有足够长度
        return content.innerHTML;
      }
    }

    // 如果找不到常见内容容器，进行更智能的内容识别
    // 步骤1：找到所有较长的文本区块
    const textBlocks = [];
    const allElements = document.querySelectorAll('div, section, article');
    
    allElements.forEach(element => {
      // 排除已知的非内容区域
      if (element.matches('.reader-chatbox, header, footer, nav, .sidebar, .widget, .ad, .comments, .navigation')) {
        return;
      }
      
      const text = element.innerText;
      const textLength = text.length;
      
      // 计算文本密度分数：文本长度除以HTML大小
      const htmlSize = element.innerHTML.length;
      const textDensity = htmlSize > 0 ? textLength / htmlSize : 0;
      
      // 计算段落密度：段落数量除以文本长度
      const paragraphs = element.querySelectorAll('p').length;
      const paragraphDensity = textLength > 0 ? paragraphs / textLength : 0;
      
      // 仅考虑有意义的内容块
      if (textLength > 300) {
        textBlocks.push({
          element,
          textLength,
          textDensity,
          paragraphDensity,
          // 计算总得分，优先考虑文本长度和段落密度
          score: textLength * 0.1 + textDensity * 500 + paragraphDensity * 2000
        });
      }
    });
    
    // 按分数排序
    textBlocks.sort((a, b) => b.score - a.score);
    
    // 返回得分最高的内容区块
    if (textBlocks.length > 0) {
      return textBlocks[0].element.innerHTML;
    }
    
    // 最后的备选：如果上面的方法都失败，返回整个body内容
    return document.body.innerHTML;
  }

  // 清理格式
  function cleanFormatting(element) {
    // 扩展需要移除的选择器集合
    const removeSelectors = new Set([
      'img:not(.important-image)',  // 移除大部分图片，保留有特定标记的
      '.advertisement', '.ads', '.ad-container',
      '.social-share', '.share-buttons', '.social-links',
      '.comment-section', '.comments', '#comments',
      '.related-posts', '.related-articles', '.suggested-content',
      '.navigation', '.pagination', '.nav-links',
      '.sidebar', '.widget-area', '.widget',
      '.footer', '.site-footer', 'footer',
      '.header', '.site-header', 'header:not(h1,h2,h3,h4,h5,h6)',
      '.menu', '.nav', '.navbar',
      '.popup', '.modal', '.overlay',
      '.newsletter', '.subscription', '.subscribe-form',
      '.author-bio', '.author-profile',
      '.tags', '.categories', '.post-meta',
      'iframe', 'script', 'style', 'noscript',
      '.cookie-notice', '.gdpr', '.consent-banner',
      'button', 'input', 'select', 'form'
    ]);

    // 保留的标签集合
    const preserveTags = new Set([
      'A', 'STRONG', 'B', 'I', 'EM', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 
      'P', 'BLOCKQUOTE', 'UL', 'OL', 'LI', 'TABLE', 'TR', 'TD', 'TH', 'TBODY', 'THEAD',
      'PRE', 'CODE', 'HR', 'BR'
    ]);

    // 移除不需要的元素
    removeSelectors.forEach(selector => {
      try {
        element.querySelectorAll(selector).forEach(node => {
          if (node.parentNode) {
            node.parentNode.removeChild(node);
          }
        });
      } catch (e) {
        console.error(`Error removing selector ${selector}:`, e);
      }
    });

    // 处理所有元素
    const walker = document.createTreeWalker(
      element,
      NodeFilter.SHOW_ELEMENT,
      null,
      false
    );

    const nodesToRemove = [];
    let node;

    while (node = walker.nextNode()) {
      // 处理其他元素
      if (preserveTags.has(node.tagName)) {
        // 对于保留的标签，只保留必要的属性
        const allowedAttributes = ['href', 'target'];
        Array.from(node.attributes).forEach(attr => {
          if (!allowedAttributes.includes(attr.name)) {
            node.removeAttribute(attr.name);
          }
        });
        
        // 对于链接，添加在新标签页打开属性
        if (node.tagName === 'A' && node.hasAttribute('href')) {
          node.setAttribute('target', '_blank');
          node.setAttribute('rel', 'noopener noreferrer');
        }
      } else {
        // 移除所有样式相关属性
        node.removeAttribute('style');
        node.removeAttribute('class');
        node.removeAttribute('bgcolor');
        node.removeAttribute('color');
        node.removeAttribute('align');
        node.removeAttribute('width');
        node.removeAttribute('height');
        node.removeAttribute('border');
        node.removeAttribute('cellspacing');
        node.removeAttribute('cellpadding');
      }
    }

    // 移除不需要的节点
    nodesToRemove.forEach(node => {
      if (node.parentNode) {
        node.parentNode.removeChild(node);
      }
    });

    // 处理空节点和空间距
    element.querySelectorAll('*').forEach(node => {
      // 移除空节点，但保留BR这类有特殊用途的标签
      if (node.tagName !== 'BR' && node.tagName !== 'HR' && 
          (!node.textContent || !node.textContent.trim())) {
        if (node.parentNode) {
          node.parentNode.removeChild(node);
        }
      }
      
      // 移除多余的换行和空白
      if (node.childNodes.length > 0) {
        for (let i = 0; i < node.childNodes.length; i++) {
          if (node.childNodes[i].nodeType === 3) { // 文本节点
            node.childNodes[i].textContent = node.childNodes[i].textContent
              .replace(/\s+/g, ' '); // 替换连续空白为单个空格
          }
        }
      }
    });
    
    // 特殊处理：合并连续的空段落
    let emptyParagraphsFound = true;
    while (emptyParagraphsFound) {
      emptyParagraphsFound = false;
      element.querySelectorAll('p').forEach(p => {
        if (!p.textContent.trim() && p.nextElementSibling && 
            p.nextElementSibling.tagName === 'P' && !p.nextElementSibling.textContent.trim()) {
          p.parentNode.removeChild(p);
          emptyParagraphsFound = true;
        }
      });
    }
  }

  // 删除原始的ADHD辅助功能代码

  // 添加键盘快捷键支持
  document.addEventListener('keydown', (e) => {
    // ESC键退出阅读模式
    if (e.key === 'Escape' && document.querySelector('.reader-mode-active')) {
      // 更新当前标签页状态
      chrome.tabs.query({active: true, currentWindow: true}, (tabs) => {
        if (tabs.length === 0) return;
        
        chrome.runtime.sendMessage({
          type: 'updateTabState',
          tabId: tabs[0].id,
          state: {
            readerActive: false
          }
        });
      });
      
      disableReader();
    }
  });

  // 修改阅读器关闭函数来更好地处理chatbox
  window.disableReader = function() {
    // 保存当前的chatbox状态
    const existingChatbox = document.querySelector('.reader-chatbox');
    let chatboxActive = false;
    let chatboxData = null;
    
    if (existingChatbox) {
      chatboxActive = existingChatbox.classList.contains('active');
      // 尝试获取chatbox的内容，以便之后可以更完整地恢复
      chatboxData = existingChatbox.innerHTML;
    }
    
    // 清除ADHD状态
    if (window.ADHDHelper) {
      window.ADHDHelper.clear();
    }
    
    if (window._originalContent) {
      document.body.classList.remove('reader-mode-active');
      document.body.innerHTML = window._originalContent;
      
      // 如果之前存在chatbox，重新创建它
      if (chatboxActive) {
        // 检查是否可以通过ChatboxManager正确重新创建 chatbox
        if (window.ChatboxManager) {
          // 使用ChatboxManager的create方法来完整地重建chatbox
          window.ChatboxManager.create().catch(err => {
            console.error('Error recreating chatbox:', err);
            
            // 如果create方法失败，回退到手动创建
            if (!document.querySelector('.reader-chatbox')) {
              const chatbox = document.createElement('div');
              chatbox.className = 'reader-chatbox active';
              if (chatboxData) {
                chatbox.innerHTML = chatboxData;
              }
              document.body.appendChild(chatbox);
              document.body.classList.add('with-chatbox');
              
              // 尝试重新绑定事件
              window.ChatboxManager.bindEvents(chatbox);
              window.ChatboxManager.adjustPageLayout(true);
            }
          });
        } else {
          // 如果ChatboxManager不可用，手动创建基本的chatbox
          const chatbox = document.createElement('div');
          chatbox.className = 'reader-chatbox active';
          if (chatboxData) {
            chatbox.innerHTML = chatboxData;
          }
          document.body.appendChild(chatbox);
          document.body.classList.add('with-chatbox');
        }
      }
    }
    
    // 询问后台当前的chatbox状态，以确保UI和状态一致
    chrome.runtime.sendMessage({ 
      type: 'getTabState'
    }, (response) => {
      if (chrome.runtime.lastError) {
        console.error('Error getting tab state:', chrome.runtime.lastError);
        return;
      }
      
      if (response?.chatboxEnabled && !document.querySelector('.reader-chatbox.active')) {
        // 如果后台状态显示chatbox应该启用但UI中没有激活的chatbox，重新创建
        if (window.ChatboxManager) {
          window.ChatboxManager.create();
        }
      } else if (!response?.chatboxEnabled && document.querySelector('.reader-chatbox.active')) {
        // 如果后台状态显示chatbox应该禁用但UI中有激活的chatbox，移除它
        if (window.ChatboxManager) {
          window.ChatboxManager.remove();
        }
      }
    });
  };

  // 增强消息监听器，处理来自popup.js的所有消息类型
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    console.log("Reader.js received message:", message);
    
    // 处理不同类型的消息
    switch (message.type) {
      case 'getContentState':
        // 返回当前内容脚本的UI状态
        const state = {
        readerActive: document.body.classList.contains('reader-mode-active'),
        adhdActive: document.body.classList.contains('adhd-active')
        };
        
        // 如果这是一个通用请求而非只针对reader脚本，也检测chatbox状态
        if (!message.script || message.script !== 'reader') {
        state.chatboxEnabled = document.body.classList.contains('with-chatbox') && 
        !!document.querySelector('.reader-chatbox.active');
        }
        
        console.log("Reader.js sending content state:", state);
        sendResponse(state);
        break;
        
      case 'stateUpdate':
        console.log("Reader.js handling state update:", message);
        
        // 处理阅读模式状态
        if (message.hasOwnProperty('readerActive')) {
          // 只在消息明确包含readerActive属性时才处理
          if (message.readerActive && !document.body.classList.contains('reader-mode-active')) {
            // 如果应该启用阅读模式但当前未启用，则启用它
            enableReaderMode();
          } else if (!message.readerActive && document.body.classList.contains('reader-mode-active')) {
            // 如果应该关闭阅读模式但当前已启用，则关闭它
            disableReader();
          }
        }
        
        // 处理ADHD助手状态
        if (message.hasOwnProperty('adhdActive') && document.body.classList.contains('reader-mode-active')) {
          // 只在消息明确包含adhdActive属性并且阅读模式激活时才处理
          if (message.adhdActive && !document.body.classList.contains('adhd-active') && window.ADHDHelper) {
            // 如果应该启用ADHD助手但当前未启用，则启用它
            window.ADHDHelper.apply(true);
          } else if (!message.adhdActive && document.body.classList.contains('adhd-active') && window.ADHDHelper) {
            // 如果应该关闭ADHD助手但当前已启用，则关闭它
            window.ADHDHelper.apply(false);
          }
        }
        break;

      case 'toggleReaderMode':
        if (message.enabled) {
          enableReaderMode();
        } else {
          disableReader();
        }
        sendResponse({ success: true });
        break;

      case 'toggleADHDHelper':
        if (window.ADHDHelper) {
          window.ADHDHelper.apply(message.enabled);
          sendResponse({ success: true });
        } else {
          sendResponse({ success: false, error: 'ADHD Helper module not available' });
        }
        break;

      case 'updateBackgroundColor':
        document.documentElement.style.setProperty('--user-selected-bg-color', message.color);
        document.documentElement.style.setProperty('--reader-bg-color', message.color);
        updateBackgroundColor();
        sendResponse({ success: true });
        break;
    }
    
    return true; // 保持消息通道开放以异步回复
  });

  // 初始化
  try {
    // 页面加载时检查当前标签页状态，应用相应的功能
    chrome.runtime.sendMessage({ 
      type: 'getTabState',
      tabId: chrome.devtools ? chrome.devtools.inspectedWindow.tabId : null 
    }, (response) => {
      if (chrome.runtime.lastError) {
        console.error('Error getting tab state:', chrome.runtime.lastError);
        return;
      }

      console.log("Initial tab state:", response);
      
      // 如果阅读模式已启用，应用阅读模式
      if (response?.readerActive) {
        enableReaderMode();
      }
    });
  } catch (error) {
    console.error('Error during reader initialization:', error);
  }
})();