# Opening plan

The stall opens on **Friday, 3 April**, when the morning ferry comes in at 7:10. This page says what is left to do and who does it.

## This week

- [x] Pick the spot beside the ticket window
- [x] Order the benches
- [ ] Paint the sign
- [ ] Test the burner in the wind

> [!TIP]
> Try the milk tea on the ferry crew first. They will tell the truth.

## What it costs

| Thing | Price | Paid |
|---|--:|---|
| Kettle and burner | 4,200 | yes |
| Two benches | 3,600 | half |
| Sign and paint | 850 | no |
| Cups, 200 | 1,400 | yes |

## A morning at the stall

```mermaid
flowchart LR
  A[Light the burner] --> B[First kettle]
  B --> C{Ferry in?}
  C -->|yes| D[Serve tea]
  C -->|no| B
```

With $n$ guests and $k$ kettles the wait is about $t = \dfrac{5n}{60k}$ minutes.
