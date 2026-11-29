package com.alembicstudio.local

import android.app.Activity
import android.content.ContentUris
import android.content.ContentValues
import android.net.Uri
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
    lateinit var name: String
    lateinit var mime: String
}

@TauriPlugin
class MediaOutputPlugin(private val activity: Activity) : Plugin(activity) {
    private val executor = Executors.newSingleThreadExecutor()

    @Command
    fun publish(invoke: Invoke) {
        val args = invoke.parseArgs(PublishMediaArgs::class.java)
        executor.execute {
            try {
                val uri = writeMedia(args)
                invoke.resolve(JSObject().apply { put("uri", uri.toString()) })
            } catch (error: Exception) {
                invoke.reject(error.message ?: "Could not save media to DCIM.")
            }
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
        val relativePath = "DCIM/alembic/${args.folder}/"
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
