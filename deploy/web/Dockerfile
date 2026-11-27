# Builds the Vue frontend (web/) and serves it next to the API through Nginx.
# Used by the `web` profile of compose.yml; the frontend stays an independent
# npm project, this file only packages its build output.

FROM node:24-alpine AS build
WORKDIR /app
ENV NODE_ENV=development

COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY web/ ./
ARG VITE_API_BASE_URL=/api/v1
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}
RUN npm run build

FROM nginx:1.29-alpine
COPY deploy/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
