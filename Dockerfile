# The build output is platform independent, so build on the native platform.
FROM --platform=$BUILDPLATFORM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# There is no git history in here to read the version from.
ARG BIRDIE_VERSION
RUN BIRDIE_VERSION="$BIRDIE_VERSION" npm run build

FROM nginx:alpine
LABEL org.opencontainers.image.source="https://github.com/filcuk/birdie"
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
