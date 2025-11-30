from flask import Flask, request, jsonify
from google.cloud import texttospeech
import google.generativeai as genai
import os
import base64
from flask_cors import CORS
from dotenv import load_dotenv
import logging

# 设置日志
logging.basicConfig(level=logging.INFO,
                   format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

# 加载.env文件中的环境变量
load_dotenv()

app = Flask(__name__)
CORS(app)  # Enable CORS for all routes

# 从.env文件获取凭证路径（支持相对路径）
credentials_filename = os.environ.get("GOOGLE_APPLICATION_CREDENTIALS")
if credentials_filename:
    # 如果是相对路径，转换为相对于此脚本的绝对路径
    if not os.path.isabs(credentials_filename):
        credentials_path = os.path.join(os.path.dirname(__file__), credentials_filename)
    else:
        credentials_path = credentials_filename

    # 设置环境变量，因为Google客户端库会寻找这个环境变量
    os.environ["GOOGLE_APPLICATION_CREDENTIALS"] = credentials_path
    logger.info(f"GOOGLE_APPLICATION_CREDENTIALS set to: {credentials_path}")
else:
    logger.warning("Warning: GOOGLE_APPLICATION_CREDENTIALS not set in .env file")

# Initialize the Text-to-Speech client
try:
    tts_client = texttospeech.TextToSpeechClient()
    logger.info("TTS client initialized successfully")
except Exception as e:
    logger.error(f"Failed to initialize TTS client: {str(e)}")
    tts_client = None

# 从.env文件获取Gemini API密钥
GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY")
if GEMINI_API_KEY:
    try:
        genai.configure(api_key=GEMINI_API_KEY)
        logger.info("Gemini API configured successfully")
    except Exception as e:
        logger.error(f"Failed to configure Gemini API: {str(e)}")
else:
    logger.warning("Warning: GEMINI_API_KEY not set in .env file. Chat functionality will not work.")

# Configure Gemini model settings
generation_config = {
    "temperature": 0.7,
    "top_p": 0.95, #模型只会考虑累积概率达到 95% 的词汇来生成下一个词
    "top_k": 40, #模型只会考虑前 40 个最可能的词汇来生成下一个词
    "max_output_tokens": 8192,  # 提升到8192，支持5000-6000字的详细回答
}

safety_settings = [
    {"category": "HARM_CATEGORY_HARASSMENT", "threshold": "BLOCK_ONLY_HIGH"},
    {"category": "HARM_CATEGORY_HATE_SPEECH", "threshold": "BLOCK_ONLY_HIGH"},
    {"category": "HARM_CATEGORY_SEXUALLY_EXPLICIT", "threshold": "BLOCK_ONLY_HIGH"},
    {"category": "HARM_CATEGORY_DANGEROUS_CONTENT", "threshold": "BLOCK_ONLY_HIGH"},
]

# 设置Gemini模型参数
MODEL_NAME = "gemini-flash-latest"
# 获取模型信息以了解token限制
try:
    model_info = genai.get_model("models/" + MODEL_NAME)
    INPUT_TOKEN_LIMIT = model_info.input_token_limit
    OUTPUT_TOKEN_LIMIT = model_info.output_token_limit
    logger.info(f"Model token limits: input={INPUT_TOKEN_LIMIT}, output={OUTPUT_TOKEN_LIMIT}")
except Exception as e:
    # 如果无法获取模型信息，使用保守的默认值
    INPUT_TOKEN_LIMIT = 1000000  # Gemini 2.0 Pro的输入token限制是1M
    OUTPUT_TOKEN_LIMIT = 8192    # 保守估计的输出限制
    logger.warning(f"Could not get model info: {str(e)}. Using default limits: input={INPUT_TOKEN_LIMIT}, output={OUTPUT_TOKEN_LIMIT}")

# Initialize Gemini model
try:
    model = genai.GenerativeModel(
        model_name=MODEL_NAME,
        generation_config=generation_config,
        safety_settings=safety_settings
    )
    logger.info("Gemini model initialized successfully")
except Exception as e:
    logger.error(f"Failed to initialize Gemini model: {str(e)}")
    model = None

def truncate_text_by_tokens(text, max_tokens, step_size=0.1):
    """通过二分查找将文本截断到指定的token数量以内"""
    if not text or not model:
        return text
    
    # 先检查整个文本的token数量
    response = model.count_tokens(text)
    current_tokens = response.total_tokens
    
    if current_tokens <= max_tokens:
        return text
    
    # 二分查找方法
    start_ratio = 0.0
    end_ratio = 1.0
    best_text = text[:int(len(text) * 0.5)] + "..."  # 默认截取一半
    best_tokens_response = model.count_tokens(best_text)
    best_tokens = best_tokens_response.total_tokens
    
    while end_ratio - start_ratio > step_size:
        mid_ratio = (start_ratio + end_ratio) / 2
        mid_position = int(len(text) * mid_ratio)
        test_text = text[:mid_position] + "..."
        
        # 计算token
        tokens_response = model.count_tokens(test_text)
        tokens = tokens_response.total_tokens
        
        if tokens <= max_tokens:
            # 如果当前截断版本符合要求，记录下来并尝试保留更多内容
            best_text = test_text
            best_tokens = tokens
            start_ratio = mid_ratio
        else:
            # 尝试截取更少的内容
            end_ratio = mid_ratio
    
    logger.info(f"Text truncated from {current_tokens} to {best_tokens} tokens")
    return best_text

# 路由处理函数
@app.route('/synthesize', methods=['POST'])
def synthesize():
    try:
        if not tts_client:
            return jsonify({'error': "TTS client not initialized"}), 500
            
        data = request.get_json()
        if not data or 'text' not in data:
            return jsonify({'error': "No text provided"}), 400
            
        text = data['text']
        voice_name = data.get('voice', 'en-US-Neural2-C')  # Default voice
        language_code = data.get('language', 'en-US')      # Default language

        logger.info(f"Synthesizing speech for text length: {len(text)}")
        
        synthesis_input = texttospeech.SynthesisInput(text=text)
        voice = texttospeech.VoiceSelectionParams(
            language_code=language_code,
            name=voice_name
        )
        audio_config = texttospeech.AudioConfig(
            audio_encoding=texttospeech.AudioEncoding.LINEAR16  # WAV
        )

        response = tts_client.synthesize_speech(
            input=synthesis_input, voice=voice, audio_config=audio_config
        )

        audio_content_base64 = base64.b64encode(response.audio_content).decode('utf-8')
        logger.info("Speech synthesis successful")

        return jsonify({'audioContent': audio_content_base64})

    except Exception as e:
        logger.error(f"Error in synthesize: {str(e)}")
        return jsonify({'error': str(e)}), 500

@app.route('/summarize', methods=['POST'])
def summarize():
    """
    根据提供的网页内容生成摘要
    """
    if not GEMINI_API_KEY or not model:
        return jsonify({"error": "Gemini API not properly configured"}), 500
        
    try:
        data = request.json
        if not data or 'content' not in data:
            return jsonify({"error": "No content provided"}), 400
        
        content = data.get('content')
        title = data.get('title', '未知标题')
        url = data.get('url', '未知URL')
        
        # 为摘要任务计算允许的最大内容token数
        # 构建基本提示，不包括具体内容
        base_prompt = f"""
        请根据以下网页内容生成一个简洁的摘要。摘要应该捕捉网页的主要内容和关键信息。
        
        网页标题: {title}
        网页URL: {url}
        
        网页内容:
        [内容占位符]
        
        请提供一个100字左右的的简洁摘要，突出最重要的信息。摘要应该有条理、易于理解。
        必须使用网页内容的主要语言回答。
        """
        
        # 计算基本提示的token数
        base_tokens_response = model.count_tokens(base_prompt)
        base_tokens = base_tokens_response.total_tokens
        logger.info(f"Base prompt tokens (without content): {base_tokens_response}")
        
        # 计算内容的token数
        content_tokens_response = model.count_tokens(content)
        content_tokens = content_tokens_response.total_tokens
        logger.info(f"Original content: {len(content)} chars, {content_tokens_response} tokens")
        
        # 为内容预留的最大token数 (保留90%的输入限制给内容，其余10%给提示和安全边界)
        max_content_tokens = int(INPUT_TOKEN_LIMIT * 0.9) - base_tokens
        
        # 如果内容超过限制，截断它
        if content_tokens > max_content_tokens:
            content = truncate_text_by_tokens(content, max_content_tokens)
            logger.info(f"Content truncated to fit within token limit")
        
        # 构建完整提示
        prompt = f"""
        请根据以下网页内容生成一个简洁的摘要。摘要应该捕捉网页的主要内容和关键信息。
        
        网页标题: {title}
        网页URL: {url}
        
        网页内容:
        {content}
        
        请提供一个200-300字的简洁摘要，突出最重要的信息。摘要应该有条理、易于理解。
        必须使用网页内容的主要语言回答。
        请直接输出总结内容，不要添加额外的解释。
        """
        
        # 最终检查prompt的token数
        final_tokens_response = model.count_tokens(prompt)
        final_tokens = final_tokens_response.total_tokens
        logger.info(f"Final summarize prompt: {len(prompt)} chars, {final_tokens} tokens")
        
        # 调用Gemini API
        response = model.generate_content(prompt)

        # 检查是否被安全过滤器拦截
        if not response.candidates:
            logger.warning("Response blocked by safety filters with no candidates")
            return jsonify({"error": "内容被安全过滤器拦截，无法生成摘要"}), 400

        candidate = response.candidates[0]
        finish_reason = candidate.finish_reason

        # finish_reason: 0=UNSPECIFIED, 1=STOP(正常), 2=MAX_TOKENS, 3=SAFETY, 4=RECITATION, 5=OTHER
        if finish_reason == 3:  # SAFETY
            safety_ratings = candidate.safety_ratings
            ratings_info = [f"{r.category.name}: {r.probability.name}" for r in safety_ratings]
            logger.warning(f"Content blocked by safety filter: {ratings_info}")
            return jsonify({
                "error": "内容因安全原因被拦截",
                "detail": "该网页内容可能包含敏感信息，无法生成摘要。请尝试其他网页或调整安全设置。",
                "safety_ratings": ratings_info
            }), 400

        # 提取摘要文本
        summary = response.text
        logger.info(f"Summary generated successfully, length: {len(summary)}")
        logger.info(f"Token usage: {response.usage_metadata}")

        return jsonify({"summary": summary})
    
    except Exception as e:
        logger.error(f"Error generating summary: {str(e)}")
        return jsonify({"error": str(e)}), 500

@app.route('/chat', methods=['POST'])
def chat():
    """
    处理用户消息并基于网页内容返回回复
    """
    if not GEMINI_API_KEY or not model:
        return jsonify({"error": "Gemini API not properly configured"}), 500
        
    try:
        data = request.json
        if not data:
            return jsonify({"error": "No data provided"}), 400
            
        if 'message' not in data:
            return jsonify({"error": "No message provided"}), 400
        
        user_message = data.get('message')
        history = data.get('history', [])
        context = data.get('context', '')
        title = data.get('title', '未知标题')
        url = data.get('url', '未知URL')
        
        logger.info(f"Processing chat request for: '{user_message[:50]}...'")
        
        # 构建不包含上下文的系统消息
        system_message = f"""
        你是一个网页助手，你的任务是根据网页内容回答用户的问题。
        你只能基于提供的网页内容回答问题。如果问题超出网页内容范围，请礼貌地告知用户你只能回答与当前网页内容相关的问题。
        不要编造不在网页内容中的信息。如果你不确定，请坦率地告知你不知道。
        
        
        网页标题: {title}
        网页URL: {url}
        必须使用网页内容的主要语言回答。
        """
        
        # 转换历史消息为字符串格式
        history_text = ""
        if history:
            for msg in history:
                if msg['role'] == 'user':
                    history_text += f"用户: {msg['content']}\n"
                elif msg['role'] == 'assistant':
                    history_text += f"助手: {msg['content']}\n"
        
        # 当前用户问题
        current_question = f"用户: {user_message}\n助手: "
        
        # 计算各部分的token数量
        system_tokens_response = model.count_tokens(system_message)
        system_tokens = system_tokens_response.total_tokens
        
        history_tokens_response = model.count_tokens(history_text)
        history_tokens = history_tokens_response.total_tokens
        
        question_tokens_response = model.count_tokens(current_question)
        question_tokens = question_tokens_response.total_tokens
        
        context_tokens_response = model.count_tokens(context)
        context_tokens = context_tokens_response.total_tokens
        
        logger.info(f"Token counts - System: {system_tokens}, History: {history_tokens}, Question: {question_tokens}, Context: {context_tokens}")
        
        # 计算上下文可用的token数量 (保留5%作为安全边界)
        available_tokens = int(INPUT_TOKEN_LIMIT * 0.95) - system_tokens - history_tokens - question_tokens
        
        # 如果上下文超过可用token数，截断它
        if context_tokens > available_tokens:
            logger.info(f"Context needs truncation from {context_tokens} to {available_tokens} tokens")
            context = truncate_text_by_tokens(context, available_tokens)
            # 重新计算截断后的token数
            truncated_context_response = model.count_tokens(context)
            truncated_context_tokens = truncated_context_response.total_tokens
            logger.info(f"Context truncated to {truncated_context_tokens} tokens")
        
        try:
            # 构建完整提示
            prompt = system_message + "\n\n网页内容:\n" + context + "\n\n" + history_text + current_question
            
            # 最终检查prompt的token数
            final_tokens_response = model.count_tokens(prompt)
            final_tokens = final_tokens_response.total_tokens
            logger.info(f"Final chat prompt: {len(prompt)} chars, {final_tokens} tokens")
            
            # 生成响应
            response = model.generate_content(prompt)

            # 检查是否被安全过滤器拦截
            if not response.candidates:
                logger.warning("Chat response blocked by safety filters with no candidates")
                return jsonify({
                    "error": "内容被安全过滤器拦截",
                    "response": "抱歉，由于安全原因，我无法回答这个问题。请尝试以其他方式提问。"
                }), 400

            candidate = response.candidates[0]
            finish_reason = candidate.finish_reason

            # finish_reason: 0=UNSPECIFIED, 1=STOP(正常), 2=MAX_TOKENS, 3=SAFETY, 4=RECITATION, 5=OTHER
            if finish_reason == 3:  # SAFETY
                safety_ratings = candidate.safety_ratings
                ratings_info = [f"{r.category.name}: {r.probability.name}" for r in safety_ratings]
                logger.warning(f"Chat content blocked by safety filter: {ratings_info}")
                return jsonify({
                    "error": "内容因安全原因被拦截",
                    "response": "抱歉，您的问题或相关内容可能包含敏感信息，无法回答。请尝试以其他方式提问。",
                    "safety_ratings": ratings_info
                }), 400

            assistant_response = response.text

            # 记录token使用情况
            logger.info(f"Response generated successfully, length: {len(assistant_response)}")
            logger.info(f"Token usage: {response.usage_metadata}")

            return jsonify({"response": assistant_response})
            
        except Exception as inner_e:
            logger.error(f"Error during Gemini API call: {str(inner_e)}")
            
            # 尝试一种更简单的方法
            try:
                logger.info("Trying alternative approach with simpler prompt")
                
                # 为备用方法分配较少的token
                backup_context_tokens = 50000 
                truncated_context = truncate_text_by_tokens(context, backup_context_tokens)
                
                # 更简单的提示，只包含上下文和当前问题
                simple_prompt = f"""
                根据以下网页内容回答问题。
                
                网页标题: {title}
                网页内容: {truncated_context}
                必须使用网页内容的主要语言回答。
                
                问题: {user_message}
                
                回答:
                """
                
                # 检查简化提示的token数
                simple_tokens_response = model.count_tokens(simple_prompt)
                simple_tokens = simple_tokens_response.total_tokens
                logger.info(f"Simple prompt: {len(simple_prompt)} chars, {simple_tokens} tokens")
                
                response = model.generate_content(simple_prompt)

                # 检查是否被安全过滤器拦截
                if not response.candidates:
                    logger.warning("Backup chat response blocked by safety filters with no candidates")
                    return jsonify({
                        "error": "内容被安全过滤器拦截",
                        "response": "抱歉，由于安全原因，我无法回答这个问题。请尝试以其他方式提问。"
                    }), 400

                candidate = response.candidates[0]
                finish_reason = candidate.finish_reason

                if finish_reason == 3:  # SAFETY
                    safety_ratings = candidate.safety_ratings
                    ratings_info = [f"{r.category.name}: {r.probability.name}" for r in safety_ratings]
                    logger.warning(f"Backup chat blocked by safety filter: {ratings_info}")
                    return jsonify({
                        "error": "内容因安全原因被拦截",
                        "response": "抱歉，您的问题或相关内容可能包含敏感信息，无法回答。请尝试以其他方式提问。",
                        "safety_ratings": ratings_info
                    }), 400

                assistant_response = response.text

                logger.info(f"Alternative approach successful, response length: {len(assistant_response)}")
                logger.info(f"Token usage (backup method): {response.usage_metadata}")

                return jsonify({"response": assistant_response})
                
            except Exception as fallback_e:
                logger.error(f"Alternative approach also failed: {str(fallback_e)}")
                raise fallback_e
    
    except Exception as e:
        logger.error(f"Error processing chat: {str(e)}")
        return jsonify({"error": str(e)}), 500

if __name__ == '__main__':
    app.run(debug=True, port=5000)