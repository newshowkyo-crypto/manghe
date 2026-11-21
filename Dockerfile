FROM node:20-alpine
WORKDIR /app
COPY src/api/package*.json ./
RUN npm ci --production
COPY src/api ./src/api
COPY src/h5/dist ./src/h5/dist
EXPOSE 3000
CMD ["node", "src/api/index.js"]
