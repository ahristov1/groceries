# Little Market

A simple grocery list that saves its items in `groceries.json`. It needs Python 3.9 or newer and no extra packages.

## Docker deployment

Install Docker Engine and the Docker Compose plugin on your server, then copy this project to it. In the project folder run:

```sh
docker compose up -d --build
docker compose logs -f
```

Press Ctrl+C to stop following the logs (the container keeps running). On the server, visit [http://localhost:8000/groceriesprivate/](http://localhost:8000/groceriesprivate/). The port is intentionally bound to loopback, so it is not directly accessible from other machines. If port 8000 is in use, change the left-hand port in `compose.yaml` and use the new port in the tunnel configuration.

The JSON file lives at `/data/groceries.json` inside the container, in the `grocery-data` Docker named volume. It survives container restarts, rebuilds, and `docker compose down`. **Do not use `docker compose down -v`** unless you intend to delete the list. Back up the data separately:

```sh
docker compose exec -T groceries cat /data/groceries.json > grocery-backup.json
```

The file is created when the first item is saved, so add an item before the first backup. To migrate your existing `groceries.json`, start the container, then, before exposing it or using the list, run this from the folder containing your existing file:

```sh
docker compose exec -T groceries sh -c 'cat > /data/groceries.json' < groceries.json
```

This **overwrites** the container's existing list. Check the source file first and back up any data already in the container.

Update the application with `docker compose up -d --build` after copying new project files. Use `docker compose down` to stop it without removing the volume. Run only one app instance against the volume; concurrent instances are not coordinated.

## Cloudflare and an existing website

Yes, you can use `https://thinkops.eu/groceriesprivate/` and keep your other project at `https://thinkops.eu/`. The grocery app won't be linked from your other project unless you add a link there. However, **a secret-looking path is not authentication**: anyone who learns or guesses it can read and modify your list.

Set up [Cloudflare Access](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/) **before** making the route public:

1. In Cloudflare Zero Trust, create a self-hosted application for `thinkops.eu`. Add both path destinations `thinkops.eu/groceriesprivate` and `thinkops.eu/groceriesprivate/*`. The wildcard does not cover the parent path; both are needed. Do not select the whole domain, since that would also protect your other site.
2. Add an Allow policy limited to your own identity (and anyone else you explicitly trust), using your chosen login method. Do not add a bypass/public path. Verify that both the base path and its assets and API require login in a private browser window. See [Cloudflare's path matching rules](https://developers.cloudflare.com/cloudflare-one/access-controls/policies/app-paths/).
3. Configure your Cloudflare Tunnel or existing reverse proxy to send **both** `/groceriesprivate` and everything below `/groceriesprivate/` to the grocery container, while sending the rest of `thinkops.eu` to the existing site. Do not strip the prefix. This is path-based routing: DNS alone cannot route different paths to different services.
4. Configure Cloudflare Tunnel's **Protect with Access** for the grocery route to validate its Access token, and prevent direct access to the origin and Docker port. The app itself has no login or token validation. Keep port 8000 bound to localhost, do not forward it on your router, and restrict local access to trusted processes/users. Test that an unauthenticated request is blocked and your other site still works.

For example, if **the same locally managed tunnel already handles the apex domain**, add a more specific rule *before* your existing `thinkops.eu` rule in its cloudflared configuration:

```yaml
ingress:
  - hostname: thinkops.eu
    path: ^/groceriesprivate(/.*)?$
    service: http://localhost:8000
    originRequest:
      access:
        required: true
        teamName: YOUR_TEAM_NAME
        audTag:
          - YOUR_ACCESS_APPLICATION_AUDIENCE_TAG
  - hostname: thinkops.eu
    service: http://localhost:YOUR_EXISTING_SITE_PORT
  - service: http_status:404
```

Keep the existing tunnel ID, credentials and any other rules in your configuration; this is just an ingress example, not a complete replacement. Replace the placeholders with your real settings. Here `localhost` means the machine or container running **cloudflared**: if it runs in Docker, use a shared Docker network and an appropriate service address instead of localhost. The published port can remain loopback-only for host-based cloudflared; for a containerized connector, attach it to the app's Docker network rather than exposing the port publicly. `cloudflared` forwards the full path. Validate and test the rules using `cloudflared tunnel ingress validate` and `cloudflared tunnel ingress rule`, then apply them according to your tunnel setup. See [Cloudflare's ingress documentation](https://developers.cloudflare.com/tunnel/features/locally-managed-tunnels/configuration-file/) and [Access origin settings](https://developers.cloudflare.com/tunnel/reference/origin-parameters/#access-settings).

If `thinkops.eu` currently points elsewhere, do **not** replace its DNS record blindly: that can take your existing site offline. Route both services through its existing origin/reverse proxy, or deliberately migrate both routes to a tunnel. If you have a remotely managed tunnel, configure equivalent ordered hostname/path routes in Cloudflare instead of editing the local YAML.

## Run without Docker

From this folder, run:

```sh
python3 server.py
```

Open [http://localhost:8000](http://localhost:8000). Keep the server running while using the list; press Ctrl+C to stop it. Add items, check them off, edit them with the pencil, or delete them with the bin. Changes are saved to the JSON file.

### Use from your phone

Connect the phone and computer to the same trusted Wi-Fi network. Start the server with:

```sh
python3 server.py --host 0.0.0.0
```

On the phone, open `http://YOUR-COMPUTERS-LOCAL-IP:8000`, replacing the placeholder with your computer's local IP address. Your firewall may need to allow incoming connections.

**Note:** There is no login or encryption in the app. Anyone who can reach it directly can view and change the list. Only use direct network access on a trusted network; do not expose it to the internet without the protections above.

## Tests

```sh
python3 -m unittest discover -s tests
```
