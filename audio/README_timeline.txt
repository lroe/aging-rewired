Timeline bundle
==============
Unzip this at the project root. The main file lands in preview/js/data/timeline.js.

preview/js/data/timeline.js -> the file the preview imports
timeline.json               -> same data for scripts / inspection
whisper_words.json          -> raw faster-whisper words (debugging)
line_timings.csv            -> one row per spoken paragraph (scene map)
narration.txt               -> the exact script used for alignment
narration.srt               -> YouTube captions (upload in YouTube Studio)

For YouTube, upload narration.srt directly under Subtitles in YouTube Studio.

Audio: full_narration.wav
Duration: 668.760 seconds
Model: small.en
Similarity: 0.952
Words: 1638 whisper / 1754 script tokens
SRT: 208 cues | max 74 chars | max 5.7 seconds
