FROM node:22-trixie-slim

RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends ffmpeg fontconfig fonts-noto-cjk tzdata && rm -rf /var/lib/apt/lists/*
WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .

RUN mkdir -p /usr/local/share/fonts/orihani && cp src/assets/KyoboHandwriting2024psw.ttf /usr/local/share/fonts/orihani/ && fc-cache -f && fc-match "Kyobo Handwriting 2024 psw"
RUN npm run build

EXPOSE 8080

ENV NODE_ENV=production
CMD ["node","--import","./oriSynthetic.mjs","--max-old-space-size=256","server-dist/server.cjs"]
