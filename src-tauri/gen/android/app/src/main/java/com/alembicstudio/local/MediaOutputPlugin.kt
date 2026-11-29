package com.alembicstudio.local

import android.app.Activity
import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.activity.result.ActivityResult
import androidx.documentfile.provider.DocumentFile
import app.tauri.annotation.ActivityCallback
import android.provider.BaseColumns
import android.provider.MediaStore
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.io.File
import java.io.IOException
import java.util.concurrent.Executors

@InvokeArg
class PublishMediaArgs {
    lateinit var stage: String
    lateinit var folder: String
    var sub: String = ""
    lateinit var name: String
    lateinit var mime: String
}

@InvokeArg
class PlaceMediaArgs {
    lateinit var folder: String
    var sub: String = ""
    lateinit var name: String
    lateinit var mime: String
}

@InvokeArg
class MediaFileArg {
    lateinit var name: String
    lateinit var mime: String
}

@InvokeArg
class RemoveMediaArgs {
    lateinit var folder: String
    var files: Array<MediaFileArg> = emptyArray()
    var project: Boolean = false
}

@InvokeArg
class OpenUrlArgs {
    lateinit var url: String
}

@TauriPlugin
class MediaOutputPlugin(private val activity: Activity) : Plugin(activity) {
    private val executor = Executors.newSingleThreadExecutor()
    private val prefs = activity.getSharedPreferences("alembic-media", Context.MODE_PRIVATE)

    /** the folder the user picked (Storage Access Framework tree), or null for DCIM/alembic */
    private fun pickedTree(): Uri? {
        val saved = prefs.getString("tree", null) ?: return null
        val uri = Uri.parse(saved)
        val granted = activity.contentResolver.persistedUriPermissions.any { it.uri == uri && it.isWritePermission }
        return if (granted) uri else null
    }

    private fun describe(): JSObject {
        val tree = pickedTree()
        val label = tree?.let { treeLabel(it) } ?: "DCIM/alembic"
        return JSObject().apply {
            put("root", label)
            put("custom", tree != null)
        }
    }

    /** "primary:Pictures/Alembic" → "Pictures/Alembic" (other volumes keep their id) */
    private fun treeLabel(uri: Uri): String {
        val id = runCatching { android.provider.DocumentsContract.getTreeDocumentId(uri) }.getOrNull() ?: return uri.toString()
        val volume = id.substringBefore(':')
        val path = id.substringAfter(':', "")
        return if (volume == "primary") path.ifEmpty { "Internal storage" } else "$volume:$path"
    }

    /** Opens a link in the browser or the app that handles it (e.g. Obtainium). */
    @Command
    fun openUrl(invoke: Invoke) {
        val args = invoke.parseArgs(OpenUrlArgs::class.java)
        try {
            activity.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(args.url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            invoke.resolve(JSObject())
        } catch (error: Exception) {
            invoke.reject(error.message ?: "No app can open this link.")
        }
    }

    @Command
    fun root(invoke: Invoke) {
        invoke.resolve(describe())
    }

    @Command
    fun chooseFolder(invoke: Invoke) {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).apply {
            addFlags(
                Intent.FLAG_GRANT_READ_URI_PERMISSION or
                    Intent.FLAG_GRANT_WRITE_URI_PERMISSION or
                    Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
            )
        }
        startActivityForResult(invoke, intent, "onFolderPicked")
    }

    @ActivityCallback
    private fun onFolderPicked(invoke: Invoke, result: ActivityResult) {
        val uri = result.data?.data
        if (result.resultCode != Activity.RESULT_OK || uri == null) {
            invoke.resolve(describe().apply { put("cancelled", true) })
            return
        }
        try {
            val flags = Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
            activity.contentResolver.takePersistableUriPermission(uri, flags)
            releaseOldTree(uri)
            prefs.edit().putString("tree", uri.toString()).apply()
            invoke.resolve(describe())
        } catch (error: Exception) {
            invoke.reject(error.message ?: "Could not use that folder.")
        }
    }

    @Command
    fun resetFolder(invoke: Invoke) {
        releaseOldTree(null)
        prefs.edit().remove("tree").apply()
        invoke.resolve(describe())
    }

    private fun releaseOldTree(keep: Uri?) {
        val old = prefs.getString("tree", null)?.let { Uri.parse(it) } ?: return
        if (old == keep) return
        runCatching {
            activity.contentResolver.releasePersistableUriPermission(
                old,
                Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
            )
        }
    }

    @Command
    fun publish(invoke: Invoke) {
        val args = invoke.parseArgs(PublishMediaArgs::class.java)
        executor.execute {
            try {
                val tree = pickedTree()
                val uri = if (tree != null) writeToTree(tree, args) else writeMedia(args)
                invoke.resolve(JSObject().apply { put("uri", uri.toString()) })
            } catch (error: Exception) {
                invoke.reject(error.message ?: "Could not save media to DCIM.")
            }
        }
    }

    private fun mediaPath(folder: String, sub: String) =
        if (sub.isEmpty()) "DCIM/alembic/$folder/" else "DCIM/alembic/$folder/$sub/"

    private fun childDir(parent: DocumentFile, name: String, create: Boolean): DocumentFile? =
        parent.findFile(name)?.takeIf { it.isDirectory } ?: if (create) parent.createDirectory(name) else null

    /** Moves an already saved file between the project folder and its rejected/ subfolder. placed=false: never saved. */
    @Command
    fun place(invoke: Invoke) {
        val args = invoke.parseArgs(PlaceMediaArgs::class.java)
        executor.execute {
            try {
                val tree = pickedTree()
                val placed = if (tree != null) placeInTree(tree, args) else placeInMediaStore(args)
                invoke.resolve(JSObject().apply { put("placed", placed) })
            } catch (error: Exception) {
                invoke.reject(error.message ?: "Could not move the media file.")
            }
        }
    }

    private fun placeInTree(tree: Uri, args: PlaceMediaArgs): Boolean {
        val root = DocumentFile.fromTreeUri(activity, tree) ?: return false
        val project = childDir(root, args.folder, false) ?: return false
        val rejected = childDir(project, "rejected", args.sub.isNotEmpty())
        val (target, other) = if (args.sub.isEmpty()) project to rejected else rejected to project
        if (target == null) return false
        if (target.findFile(args.name) != null) return true
        val source = other?.findFile(args.name) ?: return false
        val resolver = activity.contentResolver
        val moved = runCatching {
            android.provider.DocumentsContract.moveDocument(resolver, source.uri, other.uri, target.uri)
        }.getOrNull()
        if (moved == null) {
            // provider can't move: copy, then delete the original
            val copy = target.createFile(args.mime, args.name) ?: throw IOException("Could not create the media file.")
            val input = resolver.openInputStream(source.uri) ?: throw IOException("Could not read the media file.")
            val output = resolver.openOutputStream(copy.uri, "w") ?: throw IOException("Could not open the media file.")
            input.use { i -> output.use { o -> i.copyTo(o) } }
            source.delete()
        }
        if (args.sub.isEmpty() && rejected != null && rejected.listFiles().isEmpty()) rejected.delete()
        return true
    }

    private fun placeInMediaStore(args: PlaceMediaArgs): Boolean {
        val resolver = activity.contentResolver
        val collection = if (args.mime.startsWith("video/")) {
            MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
        } else {
            MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
        }
        val targetPath = mediaPath(args.folder, args.sub)
        val otherPath = mediaPath(args.folder, if (args.sub.isEmpty()) "rejected" else "")
        val projection = arrayOf(BaseColumns._ID, MediaStore.MediaColumns.RELATIVE_PATH)
        val selection = "${MediaStore.MediaColumns.DISPLAY_NAME} = ? AND ${MediaStore.MediaColumns.OWNER_PACKAGE_NAME} = ? AND ${MediaStore.MediaColumns.IS_PENDING} = 0 AND ${MediaStore.MediaColumns.RELATIVE_PATH} IN (?, ?)"
        var other: Uri? = null
        resolver.query(collection, projection, selection, arrayOf(args.name, activity.packageName, targetPath, otherPath), null)?.use { cursor ->
            while (cursor.moveToNext()) {
                if (cursor.getString(1) == targetPath) return true
                other = ContentUris.withAppendedId(collection, cursor.getLong(0))
            }
        }
        val uri = other ?: return false
        val updated = resolver.update(uri, ContentValues().apply {
            put(MediaStore.MediaColumns.RELATIVE_PATH, targetPath)
        }, null, null)
        if (updated != 1) throw IOException("Could not move the media file.")
        return true
    }

    /** Deletes the saved files of images deleted in Alembic (project folder and rejected/), in both storage modes. */
    @Command
    fun remove(invoke: Invoke) {
        val args = invoke.parseArgs(RemoveMediaArgs::class.java)
        executor.execute {
            try {
                pickedTree()?.let { removeFromTree(it, args) }
                // files saved before a folder was picked live in DCIM/alembic
                removeFromMediaStore(args)
                invoke.resolve(JSObject())
            } catch (error: Exception) {
                invoke.reject(error.message ?: "Could not remove the media files.")
            }
        }
    }

    private fun removeFromTree(tree: Uri, args: RemoveMediaArgs) {
        val root = DocumentFile.fromTreeUri(activity, tree) ?: return
        val project = childDir(root, args.folder, false) ?: return
        val rejected = childDir(project, "rejected", false)
        for (f in args.files) {
            project.findFile(f.name)?.delete()
            rejected?.findFile(f.name)?.delete()
        }
        if (rejected != null && rejected.listFiles().isEmpty()) rejected.delete()
        if (args.project && project.listFiles().isEmpty()) project.delete()
    }

    private fun removeFromMediaStore(args: RemoveMediaArgs) {
        if (args.files.isEmpty()) return
        val resolver = activity.contentResolver
        val paths = arrayOf(mediaPath(args.folder, ""), mediaPath(args.folder, "rejected"))
        for (collection in listOf(
            MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY),
            MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
        )) {
            for (f in args.files) {
                resolver.delete(
                    collection,
                    "${MediaStore.MediaColumns.DISPLAY_NAME} = ? AND ${MediaStore.MediaColumns.OWNER_PACKAGE_NAME} = ? AND ${MediaStore.MediaColumns.RELATIVE_PATH} IN (?, ?)",
                    arrayOf(f.name, activity.packageName, paths[0], paths[1])
                )
            }
        }
    }

    /** Writes into <picked folder>/<project folder>/<name>; an existing file of the same size counts as written. */
    private fun writeToTree(tree: Uri, args: PublishMediaArgs): Uri {
        val source = File(args.stage)
        val root = DocumentFile.fromTreeUri(activity, tree) ?: throw IOException("The chosen folder is not available.")
        if (!root.canWrite()) throw IOException("Alembic can no longer write to the chosen folder. Choose it again in Settings → Media output.")
        var dir = childDir(root, args.folder, true) ?: throw IOException("Could not create the project folder.")
        if (args.sub.isNotEmpty()) dir = childDir(dir, args.sub, true) ?: throw IOException("Could not create the rejected folder.")
        dir.findFile(args.name)?.let { existing ->
            if (existing.length() == source.length()) return existing.uri
            throw IOException("A different file already uses this output name.")
        }
        val file = dir.createFile(args.mime, args.name) ?: throw IOException("Could not create the media file.")
        try {
            val output = activity.contentResolver.openOutputStream(file.uri, "w") ?: throw IOException("Could not open the media file.")
            output.use { destination -> source.inputStream().use { input -> input.copyTo(destination) } }
            return file.uri
        } catch (error: Exception) {
            runCatching { file.delete() }
            throw error
        }
    }

    @Suppress("DEPRECATION")
    private fun writeMedia(args: PublishMediaArgs): Uri {
        val resolver = activity.contentResolver
        val source = File(args.stage)
        val collection = if (args.mime.startsWith("video/")) {
            MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
        } else {
            MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
        }
        val relativePath = mediaPath(args.folder, args.sub)
        val projection = arrayOf(BaseColumns._ID, MediaStore.MediaColumns.IS_PENDING, MediaStore.MediaColumns.SIZE)
        val selection = "${MediaStore.MediaColumns.RELATIVE_PATH} = ? AND ${MediaStore.MediaColumns.DISPLAY_NAME} = ? AND ${MediaStore.MediaColumns.OWNER_PACKAGE_NAME} = ?"
        val valuesToMatch = arrayOf(relativePath, args.name, activity.packageName)
        val oldPending = mutableListOf<Uri>()
        resolver.query(MediaStore.setIncludePending(collection), projection, selection, valuesToMatch, null)?.use { cursor ->
            while (cursor.moveToNext()) {
                val uri = ContentUris.withAppendedId(collection, cursor.getLong(0))
                if (cursor.getInt(1) == 0) {
                    if (cursor.getLong(2) == source.length()) return uri
                    throw IOException("A different file already uses this output name.")
                }
                oldPending.add(uri)
            }
        }
        oldPending.forEach { resolver.delete(it, null, null) }

        val values = ContentValues().apply {
            put(MediaStore.MediaColumns.DISPLAY_NAME, args.name)
            put(MediaStore.MediaColumns.MIME_TYPE, args.mime)
            put(MediaStore.MediaColumns.RELATIVE_PATH, relativePath)
            put(MediaStore.MediaColumns.IS_PENDING, 1)
        }
        val uri = resolver.insert(collection, values) ?: throw IOException("Could not create the media file.")
        try {
            val output = resolver.openOutputStream(uri, "w") ?: throw IOException("Could not open the media file.")
            output.use { destination ->
                source.inputStream().use { input -> input.copyTo(destination) }
            }
            val published = resolver.update(uri, ContentValues().apply {
                put(MediaStore.MediaColumns.IS_PENDING, 0)
            }, null, null)
            if (published != 1) throw IOException("Could not publish the media file.")
            return uri
        } catch (error: Exception) {
            runCatching { resolver.delete(uri, null, null) }
            throw error
        }
    }
}
