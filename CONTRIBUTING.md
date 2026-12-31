# Helping with Pata

Thank you for looking in.

## Report what went wrong

Open a [bug report](../../issues/new?template=bug.yml) with the steps, what you expected and what happened. If a file draws wrongly, the shortest piece of Markdown that shows it is worth more than a picture.

**Issues can be read by everyone.** Don't attach private documents or pictures that show your file names. Make up a small file instead.

If the installer stops, it leaves `pata-build.log` on your Desktop. The last lines of it help.

A hole in security goes the private way, as [SECURITY.md](SECURITY.md) says.

## Change the code

1. For anything bigger than a small fix, open an issue first, so that nobody works in vain.
2. `npm install`, `npm run vendor` and `npm test` work on any computer with Node 22. The [readme](README.md#where-things-are) has the map.
3. Add a test with the change where one can show it.
4. Keep these four as they are: a document can't run anything, nothing goes on the network without a yes, the only edit is a ticked box, and nothing works while you only read.

What you send in comes under the [Apache License 2.0](LICENSE), like the rest. If you add a library, a font or a grammar, name it and its license in [NOTICE](NOTICE), and put its text in `licenses/`. Nothing under the GPL goes into the app.
