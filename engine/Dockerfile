FROM python:3.12-slim
# ffmpeg makes the MP4 videos; fonts are not needed (the slides arrive as pictures)
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY engine/requirements.txt engine/requirements.txt
RUN pip install --no-cache-dir -r engine/requirements.txt
# natural (neural) narration voices; the service still starts, and videos are made without a voice, if this package cannot be installed
RUN pip install --no-cache-dir edge-tts || echo 'edge-tts not installed'
COPY engine/ engine/
COPY web/modules.json web/modules.json
# The weekly template ships inside this PRIVATE repository (engine/templates). Never make the repo or the image public.
ENV TEMPLATE=/app/engine/templates/VF_BP_Weekly_Template.pptx PORT=8787
USER nobody
EXPOSE 8787
CMD ["python", "-I", "engine/server.py"]
