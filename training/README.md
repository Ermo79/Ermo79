# Train your own voice

This guide turns your recordings into a voice the app uses to read your manuscripts aloud. The voice runs on your own device, works offline, and costs nothing.

## What you need

- About **30 to 60 minutes** of recordings, made in the app under **My voice**. That is roughly 400 to 800 short sentences, and you can spread it over several sessions.
- A free **Google account**, for Google Colab and Google Drive.
- A few hours for training. You don't have to watch it run.

## Steps

1. **Record.** Open **My voice** in the app, confirm that the voice is your own, and read the sentences shown.
   - Use a quiet room and keep the same distance from the microphone each time.
   - If you stumble, tap ● again to redo the sentence.
2. **Download the training set.** Tap **Download training set** to get `my-voice-dataset.zip`. It contains a `wavs/` folder of 22,050 Hz mono WAV clips and a `metadata.csv` file with one `file.wav|text` line per clip.
3. **Open the notebook in Colab.**
   - Go to <https://colab.research.google.com>, choose **File → Open notebook → GitHub**, and open `training/train_my_voice.ipynb` from this repository.
   - You can also upload the notebook file from your computer instead.
4. **Turn on the GPU.** Choose **Runtime → Change runtime type → T4 GPU**, then **Save**.
5. **Run the cells in order.** The notebook does the following:
   - connects your Google Drive and keeps all progress in a folder called `my-voice`;
   - asks for `my-voice-dataset.zip`. You can also put the file in `My Drive/my-voice/` beforehand.
   - installs Piper's training tools;
   - downloads a ready-made English voice to start from. Fine-tuning that voice needs far less data than training a new one.
   - trains the model. If Colab disconnects, run all the cells again and training continues from the last save.
   - exports and downloads `my-voice.onnx` and `my-voice.onnx.json`.
6. **Install the voice.** In the app, open **My voice → Add voice files** and choose both files together. Then tap **▶ Hear a sample**.
7. **Listen.** Open any manuscript and tap **Listen**. The player's voice menu now lists **🎙 My voice** first, and it is used by default.

Add the two voice files on every device where you want your voice. Registry backups don't include them because the files are large, about 60 MB.

## If it doesn't sound right

- **Rough or robotic:** train longer. Raise `EXTRA_EPOCHS` in step 5 of the notebook, for example to 2000, then run that cell and the export cell again. Training continues from where it stopped.
- **Mispronounced words:** record more sentences, especially ones that contain those words.
- **Background hiss:** re-record the affected clips in a quieter place. In the app, go to the sentence, then tap ● to record it again.

## Notes

- The notebook uses [Piper](https://github.com/OHF-Voice/piper1-gpl) (GPL-3.0) and fine-tunes from the public checkpoints at `rhasspy/piper-checkpoints` on Hugging Face.
- The notebook couldn't be run while it was being written, because it needs a GPU and access to Hugging Face. The in-app recording, packaging, voice installation and playback have all been tested. If a notebook cell fails, the error message at the bottom of that cell shows what went wrong.
- Record and train only your own voice, or a voice whose owner has given permission.
