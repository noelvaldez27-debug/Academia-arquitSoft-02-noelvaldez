FROM node:20-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY index.html tsconfig.json vite.config.ts ./
COPY src ./src
ARG ENTREGAS_ADMINISTRATIVAS_PDF_HABILITADAS=false
ENV ENTREGAS_ADMINISTRATIVAS_PDF_HABILITADAS=${ENTREGAS_ADMINISTRATIVAS_PDF_HABILITADAS}
ARG DEMO_ACADEMICO_HABILITADO=false
ENV DEMO_ACADEMICO_HABILITADO=${DEMO_ACADEMICO_HABILITADO}
RUN npm run build

FROM nginx:alpine
RUN apk add --no-cache ca-certificates
ENV API_BACKEND_URL=http://backend:3000 \
    PORT=80
COPY nginx.conf /etc/nginx/templates/default.conf.template
COPY 15-resolver.envsh /docker-entrypoint.d/15-resolver.envsh
RUN chmod +x /docker-entrypoint.d/15-resolver.envsh
COPY --from=build /app/dist /usr/share/nginx/html
