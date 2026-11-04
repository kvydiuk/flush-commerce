* Database only
```
cp .env.example .env              # optional; compose has the same defaults
docker compose up -d              # starts Postgres only
docker compose ps                 # wait until postgres shows "healthy"
pnpm start:dev                    # run the API on your machine
```
* Build and run the production image
```
docker build -t flash-commerce:local .
docker run --rm -p 3000:3000 flash-commerce:local
curl localhost:3000
```
* Or run the image together with the DB through compose:
```
docker compose --profile app up --build
```
* Clean up:
```
docker compose down        # keeps DB data
docker compose down -v     # also deletes the DB volume
```
* Build image and push to DockerHub
```
docker buildx build \
  --platform linux/arm64 \
  --tag DOCKERHUB_USER/flash-commerce-api:1.0.0 \
  --push \
  .
```