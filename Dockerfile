FROM python:3.13-slim

WORKDIR /app
COPY server.py index.html style.css app.js ./
COPY groceries.json todos.json ./
RUN echo '#!/bin/sh\n\
# Initialize data directory and files if they don'"'"'t exist\n\
mkdir -p /data\n\
if [ ! -f /data/groceries.json ]; then\n\
  cp /app/groceries.json /data/groceries.json\n\
fi\n\
if [ ! -f /data/todos.json ]; then\n\
  cp /app/todos.json /data/todos.json\n\
fi\n\
exec python -u server.py --host 0.0.0.0 --port 8000 --data-file /data/groceries.json --todos-file /data/todos.json --base-path /groceriesprivate' > /app/entrypoint.sh && \
    chmod +x /app/entrypoint.sh
EXPOSE 8000
ENTRYPOINT ["/bin/sh", "/app/entrypoint.sh"]
