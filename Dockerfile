FROM python:3.13-slim

WORKDIR /app
RUN groupadd --system --gid 10001 groceries \
    && useradd --system --uid 10001 --gid groceries groceries \
    && mkdir /data \
    && chown groceries:groceries /data
COPY --chown=groceries:groceries server.py index.html style.css app.js ./
USER groceries
EXPOSE 8000
CMD ["python", "-u", "server.py", "--host", "0.0.0.0", "--port", "8000", "--data-file", "/data/groceries.json", "--base-path", "/groceriesprivate"]
