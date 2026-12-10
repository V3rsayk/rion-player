# Set up Jellyfin on a Smart TV

Ask your server owner for the server address and the Jellyfin login. For a TV away from home, use the public HTTPS address they gave you.

## LG Smart TV

1. Press **Home**, open **Apps** or **LG Content Store**, then search for and install **Jellyfin**.
2. Open Jellyfin. Enter the complete server address and select **Connect**. If the app is already connected elsewhere, open the profile menu and choose **Select Server** first.
3. Sign in with the shared account. If **Who’s watching?** appears, use the arrow keys and **OK** to pick your profile. The **Switch profile** button near your avatar opens the picker again.

If the LG app is unavailable in your store, check the device setup options in the [Jellyfin webOS project](https://github.com/jellyfin/jellyfin-webos).

### Older LG TVs on the home network

If your host gave you a separate LG compatibility address, enter it exactly as provided. For S-Rion servers that use the older LG helper, the address usually ends in `:8097` and works on the home network. Use the public HTTPS address when away from home. On older TVs, the availability of Recommendations and Requests depends on the server’s compatibility setup.

## Other Smart TVs and streaming devices

| Platform | Where to find the client |
| --- | --- |
| Android TV or Google TV | Search for **Jellyfin** in the Play Store. |
| Amazon Fire TV | Search for **Jellyfin** in the Amazon Appstore. |
| Roku | Add **Jellyfin** from the Roku Channel Store. |
| Samsung TV | Search for **Jellyfin** in the Samsung TV app store on supported models. |
| Apple TV | Search for **Swiftfin** in the App Store. |

Open the app, enter the server address, and sign in. Bonfire profile selection and Seerr request buttons depend on the TV client and the server’s settings. If the picker is unavailable on your TV, ask the host for an individual Jellyfin login to keep your watch history separate. You can manage family profiles or request titles in Jellyfin on a computer or phone. [Jellyfin client downloads](https://jellyfin.org/downloads/clients/all/) · [Bonfire client compatibility](https://github.com/AHouseOfBards/Bonfire/blob/main/docs/clients.md)

## If the TV cannot connect

- Check that the address starts with `https://` when you’re using the public link and that you copied the whole address.
- Keep the same server address when signing back in after a password change.
- On an older LG, close and reopen Jellyfin after switching to the home compatibility address.
