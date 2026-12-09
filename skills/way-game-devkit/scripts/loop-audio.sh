#!/bin/sh
# 从一首歌里切出一段能无缝循环的 MP3（单声道、低码率，适合内嵌进包）。
# 接缝做 1 秒交叉淡化；首尾各垫 0.5 秒循环自身的内容，抵消手机 MP3 解码器的起始延迟，
# 所以播放时的循环点是 0.5 s 和 0.5 + 长度 s（脚本末尾会打印）。
#
#   sh loop-audio.sh <源文件> <输出.mp3> <起点秒> <长度秒> [码率 默认 32k] [采样率 默认 22050]
# 2 分钟 64k 约 0.94 MiB；要进小红书包，单首须 ≤ 1 MiB。
set -e
SRC="$1"; OUT="$2"; S="$3"; LEN="$4"; BR="${5:-32k}"; AR="${6:-22050}"
[ -n "$LEN" ] || { echo "usage: loop-audio.sh <源> <输出.mp3> <起点秒> <长度秒> [码率] [采样率]"; exit 1; }
E=$(echo "$S + $LEN" | bc -l); E1=$(echo "$E + 1" | bc -l); PRE=$(echo "$LEN - 0.5" | bc -l)
ffmpeg -loglevel error -y -i "$SRC" -filter_complex "
  [0:a]aresample=$AR,pan=mono|c0=0.5*c0+0.5*c1,asplit=2[a][b];
  [a]atrim=$S:$E,asetpts=PTS-STARTPTS[body];
  [b]atrim=$E:$E1,asetpts=PTS-STARTPTS,afade=t=out:d=1:curve=qsin[tail];
  [body]asplit=2[b1][b2];
  [b1]atrim=0:1,asetpts=PTS-STARTPTS,afade=t=in:d=1:curve=qsin[head];
  [b2]atrim=1:$LEN,asetpts=PTS-STARTPTS[rest];
  [head][tail]amix=inputs=2:normalize=0[seam];
  [seam][rest]concat=n=2:v=0:a=1,asplit=3[L1][L2][L3];
  [L1]atrim=$PRE:$LEN,asetpts=PTS-STARTPTS[pre];
  [L3]atrim=0:0.5,asetpts=PTS-STARTPTS[post];
  [pre][L2][post]concat=n=3:v=0:a=1,loudnorm=I=-16:TP=-1.5[out]" \
  -map "[out]" -ar "$AR" -c:a libmp3lame -b:a "$BR" "$OUT"
echo "$OUT  $(wc -c < "$OUT" | tr -d ' ') bytes  loopStart=0.5  loopEnd=$(echo "0.5 + $LEN" | bc -l)"
