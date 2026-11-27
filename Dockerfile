FROM node:22-alpine AS frontend
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM python:3.12-slim
WORKDIR /app
COPY server.py ./server.py
COPY --from=frontend /app/dist ./dist
ENV HOST=0.0.0.0
ENV PORT=10000
ENV NOTICE_DB_PATH=/var/data/notice_board.db
EXPOSE 10000
CMD ["python", "server.py"]
