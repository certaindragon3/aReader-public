/**
 * popup.js
 * 负责popup.html的交互逻辑
 */

document.addEventListener('DOMContentLoaded', async () => {
  const readerToggle = document.getElementById('readerModeToggle');
  const adhdToggle = document.getElementById('adhdHelperToggle');
  const dyslexiaToggle = document.getElementById('dyslexiaSupportToggle');
  const bgColorSelect = document.getElementById('bgColorSelect');
  const chatboxToggle = document.getElementById('chatboxToggle');
  
  // 初始禁用所有控件
  readerToggle.disabled = true;
  adhdToggle.disabled = true;
  dyslexiaToggle.disabled = true;
  bgColorSelect.disabled = true;
  chatboxToggle.disabled = true;

  try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab) {
          throw new Error('No active tab found');
      }

      // 获取背景色全局设置
      const storageState = await chrome.storage.local.get(['backgroundColor']);

      // 创建一个内容脚本状态的综合视图
      let readerState = null;
      let chatboxState = null;

      // 从reader.js获取状态
      try {
          await new Promise((resolve) => {
              chrome.tabs.sendMessage(
                  tab.id, 
                  { type: 'getContentState', script: 'reader' },
                  (state) => {
                      if (chrome.runtime.lastError) {
                          console.log('Reader script not ready:', chrome.runtime.lastError.message);
                      } else if (state) {
                          console.log("Received reader state:", state);
                          readerState = state;
                      }
                      resolve();
                  }
              );
          });
      } catch (err) {
          console.warn("Error getting reader state:", err);
      }

      // 从chatbox.js获取状态 - 使用不同的消息，避免与reader.js冲突
      try {
          await new Promise((resolve) => {
              chrome.tabs.sendMessage(
                  tab.id, 
                  { type: 'getChatboxState' },
                  (state) => {
                      if (chrome.runtime.lastError) {
                          console.log('Chatbox script not ready:', chrome.runtime.lastError.message);
                      } else if (state) {
                          console.log("Received chatbox state:", state);
                          chatboxState = state;
                      }
                      resolve();
                  }
              );
          });
      } catch (err) {
          console.warn("Error getting chatbox state:", err);
      }

      // 从background获取存储的状态
      const backgroundState = await new Promise((resolve) => {
          chrome.runtime.sendMessage({ 
              type: 'getTabState', 
              tabId: tab.id 
          }, (response) => {
              if (chrome.runtime.lastError) {
                  console.error('Error getting background state:', chrome.runtime.lastError);
                  resolve(null);
              } else {
                  resolve(response);
              }
          });
      });

      // 确定最终状态：优先使用内容脚本状态，其次使用后台状态
      let finalState = {
          readerActive: false,
          adhdActive: false,
          dyslexiaActive: false,
          chatboxEnabled: false,
          preferences: {
              backgroundColor: storageState.backgroundColor
          }
      };

      // 首先应用后台状态
      if (backgroundState) {
          finalState.readerActive = backgroundState.readerActive || false;
          finalState.adhdActive = backgroundState.adhdActive || false;
          finalState.dyslexiaActive = backgroundState.dyslexiaActive || false;
          finalState.chatboxEnabled = backgroundState.chatboxEnabled || false;
          
          if (backgroundState.preferences?.backgroundColor) {
              finalState.preferences.backgroundColor = backgroundState.preferences.backgroundColor;
          }
      }

      // 应用reader.js的状态
      if (readerState) {
          // reader.js提供了阅读器和ADHD助手的UI状态
          if (readerState.hasOwnProperty('readerActive')) {
              finalState.readerActive = readerState.readerActive;
          }
          
          if (readerState.hasOwnProperty('adhdActive')) {
              finalState.adhdActive = readerState.adhdActive;
          }
          
          if (readerState.hasOwnProperty('dyslexiaActive')) {
              finalState.dyslexiaActive = readerState.dyslexiaActive;
          }
      }

      // 应用chatbox.js的状态
      if (chatboxState) {
          // chatbox.js提供了聊天框的UI状态
          if (chatboxState.hasOwnProperty('chatboxEnabled')) {
              finalState.chatboxEnabled = chatboxState.chatboxEnabled;
          }
      }

      console.log("Final combined state:", finalState);
      
      // 应用最终状态到UI
      readerToggle.checked = finalState.readerActive;
      adhdToggle.checked = finalState.adhdActive;
      dyslexiaToggle.checked = finalState.dyslexiaActive;
      chatboxToggle.checked = finalState.chatboxEnabled;
      
      if (finalState.preferences.backgroundColor) {
          bgColorSelect.value = finalState.preferences.backgroundColor;
      }

      // 启用所有控件
      readerToggle.disabled = false;
      adhdToggle.disabled = false;
      dyslexiaToggle.disabled = false;
      bgColorSelect.disabled = false;
      chatboxToggle.disabled = false;

      // 如果内容脚本状态与后台状态不一致，更新后台
      if (backgroundState && (
          (readerState && readerState.readerActive !== backgroundState.readerActive) ||
          (readerState && readerState.adhdActive !== backgroundState.adhdActive) ||
          (readerState && readerState.dyslexiaActive !== backgroundState.dyslexiaActive) ||
          (chatboxState && chatboxState.chatboxEnabled !== backgroundState.chatboxEnabled)
      )) {
          console.log("Updating background state to match content script state");
          
          // 只更新那些与后台不一致的状态
          const updates = {};
          
          if (readerState && readerState.hasOwnProperty('readerActive') && 
              readerState.readerActive !== backgroundState.readerActive) {
              updates.readerActive = readerState.readerActive;
          }
          
          if (readerState && readerState.hasOwnProperty('adhdActive') && 
              readerState.adhdActive !== backgroundState.adhdActive) {
              updates.adhdActive = readerState.adhdActive;
          }
          
          if (readerState && readerState.hasOwnProperty('dyslexiaActive') && 
              readerState.dyslexiaActive !== backgroundState.dyslexiaActive) {
              updates.dyslexiaActive = readerState.dyslexiaActive;
          }
          
          if (chatboxState && chatboxState.hasOwnProperty('chatboxEnabled') && 
              chatboxState.chatboxEnabled !== backgroundState.chatboxEnabled) {
              updates.chatboxEnabled = chatboxState.chatboxEnabled;
          }
          
          // 只在有更新时才发送
          if (Object.keys(updates).length > 0) {
              chrome.runtime.sendMessage({
                  type: 'updateTabState',
                  tabId: tab.id,
                  state: updates
              });
          }
      }

  } catch (error) {
      console.error('Failed to initialize popup:', error);
  }

  // 阅读模式监听器
  readerToggle.addEventListener('change', async () => {
      const isEnabled = readerToggle.checked;
      try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!tab) return;

        // 更新标签页状态
        chrome.runtime.sendMessage({
          type: 'updateTabState',
          tabId: tab.id,
          state: {
            readerActive: isEnabled
          }
        });

        // 直接发送消息到内容脚本，而不是重新注入脚本
        chrome.tabs.sendMessage(tab.id, {
          type: 'toggleReaderMode',
          enabled: isEnabled
        });
      } catch (error) {
        console.error('Failed to toggle reader mode:', error);
        readerToggle.checked = !readerToggle.checked;
      }
    });

    // ADHD助手监听器修改
    adhdToggle.addEventListener('change', async () => {
      try {
          const [currentTab] = await chrome.tabs.query({ active: true, currentWindow: true });
          if (!currentTab) return;

          const isEnabled = adhdToggle.checked;
          
          // 如果启用ADHD支持，首先确保关闭Dyslexia支持（互斥）
          if (isEnabled && dyslexiaToggle.checked) {
            // 先将UI同步更新，防止用户看到延迟
            dyslexiaToggle.checked = false;
            
            // 1. 首先关闭Dyslexia支持
            await new Promise(resolve => {
              // 发送消息关闭Dyslexia
              chrome.tabs.sendMessage(currentTab.id, {
                type: 'toggleDyslexiaSupport',
                enabled: false
              }, () => {
                // 更新Dyslexia状态
                chrome.runtime.sendMessage({
                  type: 'updateTabState',
                  tabId: currentTab.id,
                  state: {
                    dyslexiaActive: false
                  }
                }, resolve);
              });
            });
          }
          
          // 2. 然后启用ADHD支持
          // 更新标签页状态
          chrome.runtime.sendMessage({
            type: 'updateTabState',
            tabId: currentTab.id,
            state: {
              adhdActive: isEnabled
            }
          });
          
          // 直接发送消息到内容脚本
          chrome.tabs.sendMessage(currentTab.id, {
            type: 'toggleADHDHelper',
            enabled: isEnabled
          });
      } catch (error) {
          console.error('Failed to toggle ADHD helper:', error);
          adhdToggle.checked = !adhdToggle.checked;
      }
  });
  
  // Dyslexia支持监听器
  dyslexiaToggle.addEventListener('change', async () => {
    try {
        const [currentTab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!currentTab) return;

        const isEnabled = dyslexiaToggle.checked;
        
        // 如果启用失读症支持，首先确保关闭ADHD支持（互斥）
        if (isEnabled && adhdToggle.checked) {
          // 先将UI同步更新，防止用户看到延迟
          adhdToggle.checked = false;
          
          // 1. 首先关闭ADHD支持
          await new Promise(resolve => {
            // 发送消息关闭ADHD
            chrome.tabs.sendMessage(currentTab.id, {
              type: 'toggleADHDHelper',
              enabled: false
            }, () => {
              // 更新ADHD状态
              chrome.runtime.sendMessage({
                type: 'updateTabState',
                tabId: currentTab.id,
                state: {
                  adhdActive: false
                }
              }, resolve);
            });
          });
        }
        
        // 2. 然后启用Dyslexia支持
        // 更新标签页状态
        chrome.runtime.sendMessage({
          type: 'updateTabState',
          tabId: currentTab.id,
          state: {
            dyslexiaActive: isEnabled
          }
        });
        
        // 直接发送消息到内容脚本
        chrome.tabs.sendMessage(currentTab.id, {
          type: 'toggleDyslexiaSupport',
          enabled: isEnabled
        });
    } catch (error) {
        console.error('Failed to toggle Dyslexia support:', error);
        dyslexiaToggle.checked = !dyslexiaToggle.checked;
    }
  });

    // 修改背景色变化监听器部分
    bgColorSelect.addEventListener('change', async () => {
      const selectedColor = bgColorSelect.value;
      try {
        // 背景色是全局设置，因此保存到存储中
        await chrome.storage.local.set({ backgroundColor: selectedColor });
        
        // 更新当前标签页状态
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (tab) {
          // 更新标签页状态
          chrome.runtime.sendMessage({
            type: 'updateTabState',
            tabId: tab.id,
            state: {
              preferences: {
                backgroundColor: selectedColor
              }
            }
          });
          
          // 直接发送消息到内容脚本
          chrome.tabs.sendMessage(tab.id, {
            type: 'updateBackgroundColor',
            color: selectedColor
          });
        }
      } catch (error) {
        console.error('Failed to change background color:', error);
      }
    });

    // chatboxToggle监听器
    chatboxToggle.addEventListener('change', async () => {
      const isEnabled = chatboxToggle.checked;
      try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!tab) return;
        
        // 更新标签页状态
        chrome.runtime.sendMessage({
          type: 'updateTabState',
          tabId: tab.id,
          state: {
            chatboxEnabled: isEnabled
          }
        });
    
        // 直接发送消息到内容脚本
        chrome.tabs.sendMessage(tab.id, {
          type: 'toggleChatbox',
          enabled: isEnabled
        });
      } catch (error) {
        console.error('Failed to toggle chatbox:', error);
        chatboxToggle.checked = !chatboxToggle.checked;
      }
    });
});