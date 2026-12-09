#!/bin/zsh
# 联络表：sheet.sh <输出.jpg> <视频>...   每段取开头、中间、结尾三帧，一行一段，顺序同参数。只能看构图，看不出抖动和掉帧。
out=$1; shift; tmp=$(mktemp -d); i=0
for f; do
  n=$(ffprobe -v error -select_streams v:0 -count_packets -show_entries stream=nb_read_packets -of csv=p=0 $f)
  ffmpeg -v error -y -i $f -vf "select='eq(n,2)+eq(n,$((n/2)))+eq(n,$((n-3)))',scale=480:-2,tile=3x1" -frames:v 1 $tmp/$(printf %03d $i).jpg
  i=$((i+1))
done
ffmpeg -v error -y -pattern_type glob -i "$tmp/*.jpg" -vf "tile=1x$i" -frames:v 1 -q:v 4 $out; rm -rf $tmp
