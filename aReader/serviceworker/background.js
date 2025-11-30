/**
 * background.js
 * 负责通信
 */


// 定义标签页状态容器的类
class TabStateContainer {
  constructor() {
    this.readerActive = false;
    this.adhdActive = false;
    this.dyslexiaActive = false; // 添加失读症支持状态
    this.chatboxEnabled = false;
    this.chatData = {
      messages: [],
      summary: null,
      pageUrl: "",
      pageTitle: "",
      lastUpdated: new Date().toISOString()
    };
    this.preferences = {
      backgroundColor: null,
      fontSize: null
    };
  }
}

// 全局状态管理
const TabStateManager = {
  states: new Map(),

  // 获取标签页状态，如果不存在则创建新的
  getState(tabId) {
    if (!this.states.has(tabId)) {
      this.states.set(tabId, new TabStateContainer());
    }
    return this.states.get(tabId);
  },

  // 更新标签页状态
  updateState(tabId, updates) {
    const state = this.getState(tabId);
    
    // 对于嵌套的对象属性，需要特殊处理
    if (updates.preferences) {
      state.preferences = {...state.preferences, ...updates.preferences};
      delete updates.preferences; // 删除处理过的属性，避免覆盖
    }
    
    // 特殊处理chatData更新
    if (updates.chatData) {
      state.chatData = updates.chatData;
      delete updates.chatData;
    }
    
    // 更新其他属性
    Object.assign(state, updates);
    return state;
  },

  // 删除标签页状态
  removeState(tabId) {
    this.states.delete(tabId);
  }
};

// 监听扩展图标点击
chrome.action.onClicked.addListener((tab) => {
  const state = TabStateManager.getState(tab.id);
  state.readerActive = !state.readerActive;
  
  // 发送当前状态到content script
  chrome.tabs.sendMessage(tab.id, {
    type: 'toggleReaderMode',
    enabled: state.readerActive
  });
});

// 监听新标签页创建
chrome.tabs.onCreated.addListener((tab) => {
  // 为新标签页创建状态容器（所有选项默认关闭）
  TabStateManager.getState(tab.id);
});

// 当标签页激活时，同步该标签页的状态
chrome.tabs.onActivated.addListener((activeInfo) => {
  const state = TabStateManager.getState(activeInfo.tabId);
  
  // 发送状态到content script
  chrome.tabs.sendMessage(activeInfo.tabId, {
    type: 'stateUpdate',
    readerActive: state.readerActive,
    adhdActive: state.adhdActive,
    dyslexiaActive: state.dyslexiaActive,
        chatboxEnabled: state.chatboxEnabled
  }, () => {
    if (chrome.runtime.lastError) {
      console.log('Tab not ready for messages yet');
    }
  });
});

// 当标签页关闭时，清理状态
chrome.tabs.onRemoved.addListener((tabId) => {
  TabStateManager.removeState(tabId);
});

// 标签页更新监听器
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (changeInfo.status === 'complete') {
        // 检查是否已有此标签的状态，如果有则保留，没有则创建新的
        let state;
        if (TabStateManager.states.has(tabId)) {
            // 保留现有状态，仅更新URL相关信息
            state = TabStateManager.getState(tabId);
            state.chatData.pageUrl = tab.url;
            state.chatData.pageTitle = tab.title || "";
        } else {
            // 创建新状态
            state = new TabStateContainer();
            state.chatData.pageUrl = tab.url;
            state.chatData.pageTitle = tab.title || "";
            
            TabStateManager.states.set(tabId, state);
        }
        
        // 获取全局背景色设置
        chrome.storage.local.get(['backgroundColor'], (result) => {
            // 只应用背景色而不影响功能开关状态
            state.preferences.backgroundColor = result.backgroundColor || null;
            
            // 发送状态更新到content script
            chrome.tabs.sendMessage(tabId, {
                type: 'stateUpdate',
                readerActive: state.readerActive,
                adhdActive: state.adhdActive,
                dyslexiaActive: state.dyslexiaActive,
                chatboxEnabled: state.chatboxEnabled,
                preferences: state.preferences
            }, () => {
                if (chrome.runtime.lastError) {
                    console.log('Tab not ready for messages yet');
                }
            });
        });
    }
});

// 消息监听器
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    console.log("Background received message:", message);
    
    // 如果消息没有指定tabId，则使用sender.tab.id
    const tabId = message.tabId || (sender.tab ? sender.tab.id : null);
    
    if (message.type === 'getTabState') {
        if (!tabId) {
            console.error("No tab ID provided for getTabState");
            sendResponse(null);
            return true;
        }
        
        // 检查标签页状态是否存在
        if (!TabStateManager.states.has(tabId)) {
            chrome.tabs.query({active: true, currentWindow: true}, (tabs) => {
                // 确保是当前标签页
                if (tabs.length > 0 && tabs[0].id === tabId) {
                    // 获取当前内容脚本的状态
                    chrome.tabs.sendMessage(tabId, {type: 'getContentState'}, (contentState) => {
                        if (chrome.runtime.lastError) {
                            // 内容脚本未就绪，创建默认状态
                            const state = TabStateManager.getState(tabId);
                            sendResponse(state);
                            return;
                        }
                        
                        // 如果内容脚本返回了状态，更新后台状态
                        if (contentState) {
                            const state = TabStateManager.getState(tabId);
                            state.readerActive = contentState.readerActive || false;
                            state.adhdActive = contentState.adhdActive || false;
                            state.dyslexiaActive = contentState.dyslexiaActive || false;
                            state.chatboxEnabled = contentState.chatboxEnabled || false;
                            
                            sendResponse(state);
                        } else {
                            // 使用默认状态
                            const state = TabStateManager.getState(tabId);
                            sendResponse(state);
                        }
                    });
                } else {
                    // 非活动标签页，返回默认状态
                    const state = TabStateManager.getState(tabId);
                    sendResponse(state);
                }
            });
            
            // 异步响应
            return true;
        }
        
        const state = TabStateManager.getState(tabId);
        sendResponse(state);
        return true;
    }
    
    if (message.type === 'updateTabState') {
        if (!tabId) {
            console.error("No tab ID provided for updateTabState");
            sendResponse(null);
            return true;
        }
        
        console.log(`Updating tab ${tabId} with state:`, message.state);
        
        // 取得当前状态
        const currentState = TabStateManager.getState(tabId);
        
        // 创建新状态对象，仅更新提供的属性
        const updatedState = {};
        
        // 对于每个可能的属性，只更新消息中明确指定的部分
        if (message.state.hasOwnProperty('readerActive')) {
            updatedState.readerActive = message.state.readerActive;
        }
        
        // 在消息中包含的情况下更新dyslexiaActive状态
        if (message.state.hasOwnProperty('dyslexiaActive')) {
            updatedState.dyslexiaActive = message.state.dyslexiaActive;
            
            // 处理互斥关系: 如果启用dyslexia支持，则关闭ADHD支持
            if (message.state.dyslexiaActive) {
                updatedState.adhdActive = false;
            }
        }
        
        // 处理互斥关系: 如果包含ADHD支持状态
        if (message.state.hasOwnProperty('adhdActive')) {
            // 先设置ADHD状态
            updatedState.adhdActive = message.state.adhdActive;
            
            // 如果启用ADHD支持，则关闭失读症支持
            if (message.state.adhdActive) {
                updatedState.dyslexiaActive = false;
            }
        }
        
        if (message.state.hasOwnProperty('chatboxEnabled')) {
            updatedState.chatboxEnabled = message.state.chatboxEnabled;
        }
        
        // 仅处理消息中明确包含的偏好设置
        if (message.state.preferences) {
            updatedState.preferences = message.state.preferences;
        }
        
        // 仅处理消息中明确包含的聊天数据
        if (message.state.chatData) {
            updatedState.chatData = message.state.chatData;
        }
        
        // 更新状态
        const finalState = TabStateManager.updateState(tabId, updatedState);
        
        // 在更新状态后立即通知内容脚本同步状态
        chrome.tabs.sendMessage(tabId, {
            type: 'stateUpdate',
            readerActive: finalState.readerActive,
            adhdActive: finalState.adhdActive,
            dyslexiaActive: finalState.dyslexiaActive,
            chatboxEnabled: finalState.chatboxEnabled,
            preferences: finalState.preferences
        }, () => {
            if (chrome.runtime.lastError) {
                console.log('Tab not ready for sync state');
            }
        });
        
        sendResponse(finalState);
        return true;
    }
    
    // 新增：处理聊天数据相关的消息
    if (message.type === 'updateChatData') {
        if (!tabId) {
            console.error("No tab ID provided for updateChatData");
            sendResponse({ success: false });
            return true;
        }
        
        const state = TabStateManager.getState(tabId);
        state.chatData = message.chatData;
        sendResponse({ success: true });
        return true;
    }
    
    if (message.type === 'getChatData') {
        if (!tabId) {
            console.error("No tab ID provided for getChatData");
            sendResponse({ chatData: null });
            return true;
        }
        
        const state = TabStateManager.getState(tabId);
        sendResponse({ chatData: state.chatData });
        return true;
    }
    
    return false;
});

//tts function
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
      id: "backend-tts",
      title: "Speak out loud",
      contexts: ["selection"]
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === "backend-tts" && info.selectionText) {
      const text = info.selectionText;

      fetch('http://127.0.0.1:5000/synthesize', { // Your backend URL
          method: 'POST',
          headers: {
              'Content-Type': 'application/json',
          },
          body: JSON.stringify({ text: text })
      })
      .then(response => {
          if (!response.ok) {
              throw new Error(`HTTP error! status: ${response.status}`);
          }
          return response.json();
      })
      .then(data => {
          if (data.audioContent) {
              playAudio(tab.id, data.audioContent);
          } else if (data.error) {
              console.error("Backend error:", data.error);
                chrome.notifications.create({
                  type: 'basic',
                  iconUrl: 'images/icon48.png',
                  title: 'Backend Error',
                  message: data.error
                });
          }
      })
      .catch(error => {
          console.error("Error communicating with backend:", error);
            chrome.notifications.create({
              type: 'basic',
              iconUrl: 'images/icon48.png',
              title: 'Communication Error',
              message: 'Could not communicate with the backend server.'
            });
      });
  }
});

function playAudio(tabId, audioContent) {
  const audioDataURL = 'data:audio/wav;base64,' + audioContent;

  chrome.scripting.executeScript({
      target: { tabId: tabId },
      func: (dataUrl) => {
          const audio = new Audio(dataUrl);
          audio.play().catch(e => console.error("Audio playback error:", e));
      },
      args: [audioDataURL]
  });
}