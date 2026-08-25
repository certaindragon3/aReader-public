/**
 * chatApiService.js
 * 处理与Flask后端API的所有通信
 */

// 改进ChatApiService部分的错误处理和调试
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
        .replace(/\s+/g, ' ')      // 替换多余空白
        .replace(/\n+/g, '\n')     // 规范化换行
        .trim();
      
      // 限制内容长度
      const maxLength = 10000;
      if (mainContent.length > maxLength) {
        console.log(`内容过长(${mainContent.length}字符)，已截断至${maxLength}字符`);
        mainContent = mainContent.substring(0, maxLength) + "...";
      }
      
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
        
        // 详细的错误处理
        if (!response.ok) {
          const errorText = await response.text();
          console.error("摘要API错误状态:", response.status);
          console.error("错误响应内容:", errorText);
          throw new Error(`API错误: ${response.status} - ${errorText}`);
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
        
        // 准备简化的历史数据，只包含最近的5条消息
        const simplifiedHistory = history.slice(-5).map(msg => ({
          role: msg.role,
          content: msg.content
        }));
        
        // 准备请求体
        const requestBody = {
          message: message,
          history: simplifiedHistory,
          context: pageContext,
          title: pageTitle,
          url: pageUrl
        };
        
        // 打印请求体（去除长上下文）
        const logRequestBody = {...requestBody, context: `(${requestBody.context.length} 字符的上下文)`};
        console.log("Chat request body:", logRequestBody);
        
        // 发送到后端API
        const response = await fetch(`${this.baseUrl}/chat`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(requestBody)
        });
        
        // 详细的错误处理
        if (!response.ok) {
          const errorText = await response.text();
          console.error("聊天API错误状态:", response.status);
          console.error("错误响应内容:", errorText);
          throw new Error(`API错误: ${response.status} - ${errorText}`);
        }
        
        const data = await response.json();
        return data.response;
        
      } catch (error) {
        console.error('发送消息失败:', error);
        throw error;
      }
    }
  };
