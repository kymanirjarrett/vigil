FROM python:3.11-slim

LABEL org.opencontainers.image.source=https://github.com/kymanirjarrett/vigil

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

# Run as an unprivileged user, so a compromised dependency doesn't get root in
# the container. The app only reads its files; nothing writes to /app at runtime.
RUN useradd --system --uid 10001 --no-create-home app
USER app

EXPOSE 8000

CMD ["./start.sh"]
