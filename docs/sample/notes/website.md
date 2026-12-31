# The website

One page with the menu and the hours, on a small server.

1. Copy the page over with `rsync -av site/ stall:/srv/www/`
2. Put the settings below in `/etc/nginx/conf.d/stall.conf`
3. Check them with `nginx -t`, then reload

```nginx title="stall.conf" {3}
server {
    listen 80;
    server_name stall.example;
    root /srv/www;   # the page itself

    location ~* \.(png|webp)$ {
        expires 30d;
        add_header Cache-Control "public";
    }
}
```

```yaml title="hours.yml"
open: [mon, tue, wed, thu, fri, sat]
from: "06:30"
until: "19:00"
closed_when: heavy rain
```

> [!WARNING]
> The free certificate ends after 90 days. The timer renews it, but look once in June.
