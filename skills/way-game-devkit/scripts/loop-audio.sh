#!/bin/sh
# 从一首歌里切出一段能无缝循环的 MP3。
# 接缝做 1 秒交叉淡化；首尾各垫 0.5 秒循环自身的内容，抵消手机 MP3 解码器的起始延迟，
# 所以播放时的循环点是 0.5 s 和 0.5 + 长度 s（脚本末尾会打印）。
#
#   sh loop-audio.sh <源文件> <输出.mp3> <起点秒> <长度秒> [码率 默认 32k] [采样率 默认 22050] [声道 默认 1]
# 包里直接放 MP3 文件没有单首大小限制（1 MiB 只限 base64 内嵌）。包体宽裕用 128k 44100 2（立体声），
# 10 MiB 包吃紧才用单声道 32–64k。解码后的 PCM 按设备采样率展开、和码率无关：立体声 2 分钟约 45 MB，只留正在播的一首。
set -e
SRC="$1"; OUT="$2"; S="$3"; LEN="$4"; BR="${5:-32k}"; AR="${6:-22050}"; CH="${7:-1}"
[ -n "$LEN" ] || { echo "usage: loop-audio.sh <源> <输出.mp3> <起点秒> <长度秒> [码率] [采样率] [声道]"; exit 1; }
E=$(echo "$S + $LEN" | bc -l); E1=$(echo "$E + 1" | bc -l); PRE=$(echo "$LEN - 0.5" | bc -l)
ffmpeg -loglevel error -y -i "$SRC" -filter_complex "
  [0:a]aresample=$AR,$( [ "$CH" = 1 ] && echo 'pan=mono|c0=0.5*c0+0.5*c1,' )asplit=2[a][b];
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
  -map "[out]" -ar "$AR" -ac "$CH" -c:a libmp3lame -b:a "$BR" "$OUT"
echo "$OUT  $(wc -c < "$OUT" | tr -d ' ') bytes  loopStart=0.5  loopEnd=$(echo "0.5 + $LEN" | bc -l)"
