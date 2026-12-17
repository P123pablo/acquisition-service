FROM node:22-bookworm-slim
ENV TZ=Europe/Madrid
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
EXPOSE 3001
CMD ["node", "server.js"]