package io.github.domovou69.locatorlab

import android.os.Bundle
import android.util.Log
import android.view.ViewTreeObserver
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.compose.ui.unit.dp

// The Jetpack Compose screen of the oracle (audit/spec/cases.js, series K). A fixed screen, no JSON: Compose
// builds its accessibility nodes itself, so the attributes come from semantics, not from LabActivity's delegate.
//   tagged     testTagsAsResourceId = true: every testTag below is a resource-id
//   untagged   no testTagsAsResourceId: the same testTag is not reported
//   lazy       LazyColumn of 40 rows, 4 in full and a fifth cut by the list are in view; every row has testTag "item" (a repeated id)
//   scrolled   a scrollable Column of 10 texts in a box that shows 2: the rest lies outside the visible area
// Start: am start -S -n io.github.domovou69.locatorlab/.ComposeActivity
// Ready when logcat has "LocatorLab: ready compose".
class ComposeActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { MaterialTheme { Lab() } }
        window.decorView.viewTreeObserver.addOnDrawListener(object : ViewTreeObserver.OnDrawListener {
            var done = false
            override fun onDraw() {
                if (done) return
                done = true
                window.decorView.post { window.decorView.postDelayed({ Log.i("LocatorLab", "ready compose") }, 800) }
            }
        })
    }
}

@OptIn(ExperimentalComposeUiApi::class)
@Composable
private fun Lab() {
    Column(Modifier.fillMaxSize().systemBarsPadding()) {
        // tagged: testTag is reported as resource-id
        Column(Modifier.semantics { testTagsAsResourceId = true }) {
            Text("Tagged text", Modifier.testTag("tagged_text"))
            // a clickable Row merges its children into one node
            Row(Modifier.testTag("merged_row").clickable { }) { Text("First"); Text("Second") }
            Button(onClick = {}, modifier = Modifier.testTag("tagged_button")) { Text("Press") }
            // a Button class without merged children: the Text stays a node of its own
            Column(Modifier.testTag("role_button").semantics { role = Role.Button }) { Text("Inner text") }
            Box(Modifier.size(24.dp).testTag("icon").semantics { contentDescription = "Compose icon" })
            Text("Labelled text", Modifier.semantics { contentDescription = "Label description" })
        }
        // untagged: no testTagsAsResourceId above, testTag is not reported
        Column {
            Text("Untagged text", Modifier.testTag("untagged_text"))
            Button(onClick = {}, modifier = Modifier.testTag("untagged_button")) { Text("Press") }
        }
        Column(Modifier.semantics { testTagsAsResourceId = true }) {
            LazyColumn(Modifier.height(112.dp).testTag("lazy")) {
                items((0 until 40).toList()) { i -> Row(Modifier.testTag("item")) { Text("Item $i", Modifier.testTag("item_text")) } }
            }
            Column(Modifier.height(40.dp).testTag("scrolled").verticalScroll(rememberScrollState())) {
                for (i in 0 until 10) Text("Hidden $i", Modifier.testTag("hidden_text"))
            }
        }
    }
}
