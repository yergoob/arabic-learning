import os
import subprocess
from concurrent.futures import ThreadPoolExecutor

input_dir = r".\edge_tts\ar-EG-SalmaNeural"
output_dir = r".\edge_tts_cut\ar-EG-SalmaNeural"

os.makedirs(output_dir, exist_ok=True)

files = [f for f in os.listdir(input_dir) if f.endswith('.mp3')]

print(f"找到 {len(files)} 个文件")


def process(f):
    inp = os.path.join(input_dir, f)
    out = os.path.join(output_dir, f)

    cmd = [
        "ffmpeg",
        "-loglevel", "error",   # 减少输出
        "-i", inp,
        "-af",
        "silenceremove=start_periods=1:start_silence=0.08:start_threshold=-50dB:"
        "stop_periods=-1:stop_silence=0.08:stop_threshold=-50dB",
        "-c:a", "libmp3lame",
        "-q:a", "2",
        "-threads", "1",        # 避免单任务占满CPU
        "-y",
        out
    ]

    result = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)

    return (f, result.returncode, result.stderr)


# ⚡ 并发执行（线程数=CPU核数*2）
workers = os.cpu_count() * 2

with ThreadPoolExecutor(max_workers=workers) as executor:
    results = list(executor.map(process, files))


# 输出结果
for i, (f, code, err) in enumerate(results, 1):
    if code == 0:
        print(f"[{i}/{len(files)}] √ {f}")
    else:
        print(f"[{i}/{len(files)}] × {f} 出错: {err.decode(errors='ignore')}")

print("完成")
input("按回车退出...")