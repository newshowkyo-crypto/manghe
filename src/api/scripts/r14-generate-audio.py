#!/usr/bin/env python3
"""
生成简单的 WAV 音效文件
使用 Python 标准库生成基本音效
"""

import wave
import struct
import math
import os

def generate_click(filename, duration=0.05, frequency=1000):
    """生成点击音效"""
    sample_rate = 44100
    num_samples = int(sample_rate * duration)
    
    with wave.open(filename, 'w') as wav_file:
        wav_file.setnchannels(1)
        wav_file.setsampwidth(2)
        wav_file.setframerate(sample_rate)
        
        for i in range(num_samples):
            t = i / sample_rate
            # 衰减正弦波
            amplitude = int(32767 * math.exp(-t * 50) * math.sin(2 * math.pi * frequency * t))
            wav_file.writeframes(struct.pack('h', amplitude))

def generate_success(filename, duration=0.3):
    """生成成功音效"""
    sample_rate = 44100
    num_samples = int(sample_rate * duration)
    
    with wave.open(filename, 'w') as wav_file:
        wav_file.setnchannels(1)
        wav_file.setsampwidth(2)
        wav_file.setframerate(sample_rate)
        
        for i in range(num_samples):
            t = i / sample_rate
            # 上升音阶
            freq = 440 + 440 * t / duration
            amplitude = int(32767 * 0.5 * math.sin(2 * math.pi * freq * t))
            wav_file.writeframes(struct.pack('h', amplitude))

def generate_error(filename, duration=0.3):
    """生成错误音效"""
    sample_rate = 44100
    num_samples = int(sample_rate * duration)
    
    with wave.open(filename, 'w') as wav_file:
        wav_file.setnchannels(1)
        wav_file.setsampwidth(2)
        wav_file.setframerate(sample_rate)
        
        for i in range(num_samples):
            t = i / sample_rate
            # 下降音阶
            freq = 440 - 220 * t / duration
            amplitude = int(32767 * 0.5 * math.sin(2 * math.pi * freq * t))
            wav_file.writeframes(struct.pack('h', amplitude))

def generate_draw(filename, duration=0.5):
    """生成抽奖音效"""
    sample_rate = 44100
    num_samples = int(sample_rate * duration)
    
    with wave.open(filename, 'w') as wav_file:
        wav_file.setnchannels(1)
        wav_file.setsampwidth(2)
        wav_file.setframerate(sample_rate)
        
        for i in range(num_samples):
            t = i / sample_rate
            # 随机频率变化
            freq = 600 + 200 * math.sin(2 * math.pi * 5 * t)
            amplitude = int(32767 * 0.4 * math.sin(2 * math.pi * freq * t))
            wav_file.writeframes(struct.pack('h', amplitude))

if __name__ == '__main__':
    output_dir = 'src/h5/public/assets/audio'
    os.makedirs(output_dir, exist_ok=True)
    
    generate_click(f'{output_dir}/click.wav')
    generate_success(f'{output_dir}/success.wav')
    generate_error(f'{output_dir}/error.wav')
    generate_draw(f'{output_dir}/draw.wav')
    
    print(f'Generated audio files in {output_dir}')
    for f in os.listdir(output_dir):
        print(f'  {f}')
